import {
  createContext,
  useContext,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import type { EntityRef } from "../cad/topology/types";

interface SelectionState {
  hovered:     EntityRef | null;
  selected:    EntityRef | null;
  setHovered:  Dispatch<SetStateAction<EntityRef | null>>;
  setSelected: Dispatch<SetStateAction<EntityRef | null>>;
}

const SelectionContext = createContext<SelectionState>({
  hovered:     null,
  selected:    null,
  setHovered:  (() => undefined) as Dispatch<SetStateAction<EntityRef | null>>,
  setSelected: (() => undefined) as Dispatch<SetStateAction<EntityRef | null>>,
});

export function useSelectionContext(): SelectionState {
  return useContext(SelectionContext);
}

export function SelectionProvider({ children }: { children: ReactNode }) {
  const [hovered,  setHovered]  = useState<EntityRef | null>(null);
  const [selected, setSelected] = useState<EntityRef | null>(null);
  return (
    <SelectionContext.Provider value={{ hovered, selected, setHovered, setSelected }}>
      {children}
    </SelectionContext.Provider>
  );
}
