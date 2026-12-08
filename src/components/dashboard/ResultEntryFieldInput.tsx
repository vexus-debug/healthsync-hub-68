import { AlertTriangle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { LabField } from "@/lib/labCatalog";
import { isOutOfRange } from "@/lib/labValidation";
import { TemplateField } from "@/lib/testTemplates";

type FieldProps<T> = { field: T; value: string; onChange: (value: string) => void };

export const TemplateInput = ({ field, value, onChange, disabled }: FieldProps<TemplateField> & { disabled?: boolean }) => (
  <div className={`space-y-1 ${field.type === "textarea" ? "sm:col-span-2" : ""}`}>
    <div className="flex items-baseline justify-between gap-2">
      <Label className="text-xs font-medium text-foreground/80">
        {field.label}{field.unit ? ` (${field.unit})` : ""}
      </Label>
      {field.range && <span className="text-[10px] text-muted-foreground">Ref: {field.range}</span>}
    </div>
    {field.type === "textarea" ? (
      <Textarea value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} className="min-h-[60px] text-sm" />
    ) : field.type === "select" ? (
      <Select value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Select…" /></SelectTrigger>
        <SelectContent>
          {(field.options ?? []).map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
        </SelectContent>
      </Select>
    ) : (
      <Input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className="h-9 text-sm"
      />
    )}
  </div>
);

export const FieldInput = ({ field, value, onChange }: FieldProps<LabField>) => {
  const oor = isOutOfRange(field, value);
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <Label className="text-xs font-medium text-foreground/80">{field.label}</Label>
        {field.range && <span className="text-[10px] text-muted-foreground">Ref: {field.range}</span>}
      </div>
      <div className="relative">
        {field.type === "textarea" ? (
          <Textarea value={value} onChange={(e) => onChange(e.target.value)}
            placeholder={field.placeholder ?? "Enter observation…"}
            className="min-h-[60px] text-sm" />
        ) : field.type === "select" ? (
          <Select value={value} onValueChange={onChange}>
            <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Select…" /></SelectTrigger>
            <SelectContent>
              {(field.options ?? []).map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
            </SelectContent>
          </Select>
        ) : (
          <div className="relative">
            <Input
              type="text"
              value={value}
              onChange={(e) => onChange(e.target.value)}
              placeholder={field.placeholder ?? "—"}
              className={`h-9 text-sm ${field.unit ? "pr-14" : ""} ${oor ? "border-amber-500 bg-amber-50 text-amber-900" : ""}`}
            />
            {field.unit && (
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground font-medium">
                {field.unit}
              </span>
            )}
          </div>
        )}
        {oor && (
          <p className="text-[10px] text-amber-700 font-medium mt-0.5 flex items-center gap-1">
            <AlertTriangle className="h-3 w-3" /> Outside reference range
          </p>
        )}
      </div>
    </div>
  );
};