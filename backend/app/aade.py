"""Looking up a Greek VAT number (ΑΦΜ) in the tax registry of ΑΑΔΕ.

ΑΑΔΕ's web service "Αναζήτηση Βασικών Στοιχείων Μητρώου" (RgWsPublic2) gives,
for an ΑΦΜ, the registered name, whether it is active and its activity codes
(ΚΑΔ). Calling it needs the special credentials a business gets from TaxisNet:
set AADE_USERNAME, AADE_PASSWORD and AADE_CALLER_AFM (the platform's own ΑΦΜ).

Without them (development) a stand-in answers, so the whole flow can be used:
- any valid ΑΦΜ is active, with an agricultural ΚΑΔ, under the name given;
- an ΑΦΜ starting with 8 is active but has no agricultural ΚΑΔ (a restaurant);
- an ΑΦΜ starting with 9 is not active.

The real call follows ΑΑΔΕ's published RgWsPublic2 specification but has not
been tried against the live service yet: check it once the credentials exist.
"""

import os
import urllib.request
from dataclasses import dataclass, field
from xml.etree import ElementTree
from xml.sax.saxutils import escape

from loguru import logger

AADE_URL = "https://www1.gsis.gr/wsaade/RgWsPublic2/RgWsPublic2"


@dataclass
class Activity:
    code: str  # e.g. "01131100"
    description: str
    primary: bool

    @property
    def agricultural(self) -> bool:
        # Section 01: crop and animal production.
        return self.code.replace(".", "").startswith("01")

    @property
    def cooperative_trade(self) -> bool:
        """What cooperatives register besides farming: food processing (10),
        wholesale of farm produce and food (46.2, 46.3), storage (52.10)."""
        code = self.code.replace(".", "")
        return self.agricultural or code.startswith(("10", "462", "463", "5210"))


@dataclass
class AfmInfo:
    afm: str
    name: str
    active: bool
    address: str = ""
    activities: list[Activity] = field(default_factory=list)
    # A person (ΦΠ) or a legal entity, and its legal form («ΣΥΝΕΤΑΙΡΙΣΜΟΣ», «ΑΕ», …).
    natural_person: bool = True
    legal_form: str = ""


class AadeUnavailable(Exception):
    """The registry could not be asked (network, credentials, service down)."""


class AfmNotFound(Exception):
    """The registry has no such ΑΦΜ."""


def valid_afm(afm: str) -> bool:
    """The check digit of a Greek ΑΦΜ (9 digits)."""
    if len(afm) != 9 or not afm.isdigit() or afm == "000000000":
        return False
    total = sum(int(digit) * 2 ** (8 - i) for i, digit in enumerate(afm[:8]))
    return total % 11 % 10 == int(afm[8])


def lookup(afm: str, name_for_stand_in: str = "", cooperative_stand_in: bool = False) -> AfmInfo:
    if not os.getenv("AADE_USERNAME"):
        return _stand_in(afm, name_for_stand_in, cooperative_stand_in)
    return _ask_aade(afm)


def _registry_style(name: str) -> str:
    """Upper case without accents, as the registry writes names."""
    import unicodedata

    plain = "".join(ch for ch in unicodedata.normalize("NFD", name) if unicodedata.category(ch) != "Mn")
    return plain.upper()


def _stand_in(afm: str, name: str, cooperative: bool = False) -> AfmInfo:
    name = _registry_style(name)
    if cooperative and not afm.startswith(("8", "9")):
        # A cooperative: a legal entity that trades and packs its members' fruit.
        return AfmInfo(
            afm=afm,
            name=name,
            active=True,
            natural_person=False,
            legal_form="ΑΓΡΟΤΙΚΟΣ ΣΥΝΕΤΑΙΡΙΣΜΟΣ",
            activities=[
                Activity("46311000", "ΧΟΝΔΡΙΚΟ ΕΜΠΟΡΙΟ ΦΡΟΥΤΩΝ ΚΑΙ ΛΑΧΑΝΙΚΩΝ", True),
                Activity("01241000", "ΚΑΛΛΙΕΡΓΕΙΑ ΜΗΛΟΕΙΔΩΝ ΚΑΙ ΠΥΡΗΝΟΚΑΡΠΩΝ", False),
            ],
        )
    if afm.startswith("9"):
        return AfmInfo(afm=afm, name=name, active=False)
    if afm.startswith("8"):
        return AfmInfo(
            afm=afm,
            name=name,
            active=True,
            activities=[Activity("56101101", "ΥΠΗΡΕΣΙΕΣ ΕΣΤΙΑΤΟΡΙΟΥ", True)],
        )
    return AfmInfo(
        afm=afm,
        name=name,
        active=True,
        activities=[
            Activity("01131100", "ΚΑΛΛΙΕΡΓΕΙΑ ΛΑΧΑΝΙΚΩΝ ΣΕ ΥΠΑΙΘΡΟ", True),
            Activity("01241000", "ΚΑΛΛΙΕΡΓΕΙΑ ΜΗΛΟΕΙΔΩΝ ΚΑΙ ΠΥΡΗΝΟΚΑΡΠΩΝ", False),
        ],
    )


def _ask_aade(afm: str) -> AfmInfo:
    envelope = f"""<env:Envelope xmlns:env="http://www.w3.org/2003/05/soap-envelope"
  xmlns:ns1="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd"
  xmlns:ns2="http://rgwspublic2/RgWsPublic2Service" xmlns:ns3="http://rgwspublic2/RgWsPublic2">
  <env:Header><ns1:Security><ns1:UsernameToken>
    <ns1:Username>{escape(os.getenv("AADE_USERNAME", ""))}</ns1:Username>
    <ns1:Password>{escape(os.getenv("AADE_PASSWORD", ""))}</ns1:Password>
  </ns1:UsernameToken></ns1:Security></env:Header>
  <env:Body><ns2:rgWsPublic2AfmMethod><ns2:INPUT_REC>
    <ns3:afm_called_by>{escape(os.getenv("AADE_CALLER_AFM", ""))}</ns3:afm_called_by>
    <ns3:afm_called_for>{escape(afm)}</ns3:afm_called_for>
  </ns2:INPUT_REC></ns2:rgWsPublic2AfmMethod></env:Body>
</env:Envelope>"""
    request = urllib.request.Request(
        AADE_URL,
        data=envelope.encode("utf-8"),
        headers={"Content-Type": "application/soap+xml; charset=utf-8"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            root = ElementTree.fromstring(response.read())
    except Exception as error:
        logger.warning("ΑΑΔΕ lookup failed: {}", error)
        raise AadeUnavailable from error

    def text(parent, name: str) -> str:
        for element in parent.iter():
            if element.tag.rsplit("}", 1)[-1] == name:
                return (element.text or "").strip()
        return ""

    error_code = text(root, "error_code")
    if error_code:
        logger.warning("ΑΑΔΕ answered {}: {}", error_code, text(root, "error_descr"))
        if "NOT_FOUND" in error_code.upper() or "INVALID" in error_code.upper():
            raise AfmNotFound
        raise AadeUnavailable(error_code)

    activities = [
        Activity(text(item, "firm_act_code"), text(item, "firm_act_descr"), text(item, "firm_act_kind") == "1")
        for item in root.iter()
        if item.tag.rsplit("}", 1)[-1] == "item" and text(item, "firm_act_code")
    ]
    address = " ".join(
        part
        for part in (
            text(root, "postal_address"),
            text(root, "postal_address_no"),
            text(root, "postal_zip_code"),
            text(root, "postal_area_description"),
        )
        if part
    )
    return AfmInfo(
        afm=text(root, "afm") or afm,
        name=text(root, "onomasia"),
        # deactivation_flag: 1 = active, 2 = deactivated.
        active=text(root, "deactivation_flag") == "1",
        address=address,
        activities=activities,
        # i_ni_flag_descr: «ΦΠ» for a person, «ΜΗ ΦΠ» for a company or cooperative.
        natural_person=text(root, "i_ni_flag_descr").upper().replace(" ", "") == "ΦΠ",
        legal_form=text(root, "legal_status_descr"),
    )
