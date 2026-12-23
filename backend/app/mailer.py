"""Sending email.

Set SMTP_HOST, SMTP_PORT (default 587), SMTP_USER, SMTP_PASSWORD and MAIL_FROM
to send for real (any SMTP service: the domain's mailbox, Brevo, Postmark...).
Without SMTP_HOST, as on a developer's machine, the email is only written to
the server log, so its content (e.g. a reset code) can be read there.
"""

import os
import smtplib
import ssl
from email.message import EmailMessage

from loguru import logger


def send_email(to: str, subject: str, text: str) -> None:
    host = os.getenv("SMTP_HOST")
    if not host:
        logger.warning("No SMTP_HOST: email not sent.\nTo: {}\nSubject: {}\n\n{}", to, subject, text)
        return

    message = EmailMessage()
    message["From"] = os.getenv("MAIL_FROM") or os.getenv("SMTP_USER", "")
    message["To"] = to
    message["Subject"] = subject
    message.set_content(text)

    port = int(os.getenv("SMTP_PORT") or "587")
    user = os.getenv("SMTP_USER")
    password = os.getenv("SMTP_PASSWORD")
    try:
        if port == 465:
            with smtplib.SMTP_SSL(host, port, context=ssl.create_default_context(), timeout=15) as smtp:
                if user:
                    smtp.login(user, password or "")
                smtp.send_message(message)
        else:
            with smtplib.SMTP(host, port, timeout=15) as smtp:
                smtp.starttls(context=ssl.create_default_context())
                if user:
                    smtp.login(user, password or "")
                smtp.send_message(message)
    except Exception as error:
        logger.error("Email to {} failed: {}", to, error)
