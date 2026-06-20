interface PropertyRowProps {
  label:    string;
  value:    string;
  mono?:    boolean;
  dim?:     boolean;
  indent?:  boolean;
}

export function PropertyRow({ label, value, mono = false, dim = false, indent = false }: PropertyRowProps) {
  return (
    <div className={`insp-row${indent ? " insp-row-indent" : ""}`}>
      <span className={`insp-label${dim ? " insp-label-dim" : ""}`}>{label}</span>
      <span className={`insp-value${mono ? " insp-mono" : ""}${dim ? " insp-value-dim" : ""}`}>
        {value}
      </span>
    </div>
  );
}

interface SectionHeadProps {
  title: string;
}

export function SectionHead({ title }: SectionHeadProps) {
  return <div className="insp-section-head">{title}</div>;
}
