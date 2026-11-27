// Lab-unit handling shared by every page. Canonical unit is mg/dL.
import * as store from "./store.js";

const MMOL = { glucose: 18.016, cholesterol: 38.67 };

export const settings = () => store.getSettings();
export const isMmol = () => settings().units === "mmol";
export const unitLabel = () => (isMmol() ? "mmol/L" : "mg/dL");
export const toMg = (field, v) => (isMmol() && MMOL[field] ? v * MMOL[field] : v);
export const fromMg = (field, v) =>
  isMmol() && MMOL[field] ? +(v / MMOL[field]).toFixed(1) : +(+v).toFixed(field === "bmi" ? 1 : 0);
export const labDisplay = (field, mg) => `${fromMg(field, mg)} ${unitLabel()}`;

/** Convert a value typed in one unit system into the other. */
export function convertTyped(field, value, from, to) {
  if (from === to || !MMOL[field]) return value;
  const mg = from === "mmol" ? value * MMOL[field] : value;
  return to === "mmol" ? +(mg / MMOL[field]).toFixed(1) : Math.round(mg);
}

export const TARGETS = {
  mgdl: { glucose: "70–99 mg/dL", cholesterol: "Below 200 mg/dL" },
  mmol: { glucose: "3.9–5.5 mmol/L", cholesterol: "Below 5.2 mmol/L" },
};
