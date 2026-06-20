export interface ParamDef {
  label: string;
  defaultVal: number;
  min: number;
  max: number;
  step: number;
}

export type ParamValues = Record<string, number>;

export class ParamRegistry {
  private readonly defs: ParamDef[] = [];

  constructor(private readonly overrides: ParamValues = {}) {}

  number(
    label: string,
    defaultVal: number,
    min = 0,
    max = Math.max(defaultVal * 3, 1),
    step = 1,
  ): number {
    this.defs.push({ label, defaultVal, min, max, step });
    return label in this.overrides ? (this.overrides[label] as number) : defaultVal;
  }

  getDefs(): ParamDef[] {
    return [...this.defs];
  }
}
