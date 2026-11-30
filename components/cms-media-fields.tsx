"use client";
import { FieldLabel, useFormFields } from "@payloadcms/ui";

// «Autoría o crédito» de una imagen: con «Cartel o gráfico» habla de procedencia (quién lo difunde u organiza), y en la
// web sale «Cartel: …»; con foto o ilustración, de autoría («Foto: …»).
const useGraphic = () => useFormFields(([fields]) => fields.imageKind?.value) === "grafico";

export function CreditLabel({ path, required }: { path?: string; required?: boolean }) {
  return <FieldLabel htmlFor={`field-${(path ?? "credit").replace(/\./g, "__")}`} label={useGraphic() ? "Procedencia (quién lo difunde u organiza)" : "Autoría o crédito"} required={required ?? true} />;
}

export function CreditDescription() {
  return <div className="field-description" data-credit-help>{useGraphic()
    ? "Quién lo difunde u organiza, por ejemplo «Comisión de fiestas de Santa Lucía». En la web sale «Cartel: …»."
    : "Autor o autora de la foto, tal como debe aparecer: «Foto: …»."}</div>;
}
