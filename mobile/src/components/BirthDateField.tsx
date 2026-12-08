import React from "react";
import { DateField, type DateFieldProps } from "./DateField";

const MIN_AGE = 16;

type BirthDateFieldProps = Omit<
  DateFieldProps,
  "minimumDate" | "maximumDate" | "initialDate"
>;

/** Date-of-birth picker: users must be at least 16, wheels start ~35 years back. */
export default function BirthDateField(props: BirthDateFieldProps) {
  const today = new Date();

  return (
    <DateField
      {...props}
      minimumDate={new Date(1900, 0, 1)}
      maximumDate={
        new Date(today.getFullYear() - MIN_AGE, today.getMonth(), today.getDate())
      }
      initialDate={new Date(today.getFullYear() - 35, 0, 1)}
    />
  );
}
