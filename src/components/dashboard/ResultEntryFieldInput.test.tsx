import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FieldInput, TemplateInput } from "./ResultEntryFieldInput";

const plusGrades = ["+", "++", "+++"];

describe("dashboard result inputs", () => {
  it.each(plusGrades)("accepts %s in numeric catalog fields", (grade) => {
    const onChange = vi.fn();
    render(<FieldInput field={{ key: "protein", label: "Protein", type: "number" }} value="" onChange={onChange} />);

    const input = screen.getByRole("textbox");
    expect(input).toHaveAttribute("type", "text");
    fireEvent.change(input, { target: { value: grade } });
    expect(onChange).toHaveBeenCalledWith(grade);
  });

  it.each(plusGrades)("accepts %s in numeric test-template fields", (grade) => {
    const onChange = vi.fn();
    render(<TemplateInput field={{ key: "result", label: "Result", type: "number" }} value="" onChange={onChange} />);

    const input = screen.getByRole("textbox");
    expect(input).toHaveAttribute("type", "text");
    fireEvent.change(input, { target: { value: grade } });
    expect(onChange).toHaveBeenCalledWith(grade);
  });
});