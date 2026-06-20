import { createContext, useContext, type ReactNode } from "react";
import type { TopologyMap } from "../cad/topology/types";

interface TopoState {
  topologyMap: TopologyMap | null;
}

const TopoContext = createContext<TopoState>({ topologyMap: null });

export function useTopoContext(): TopoState {
  return useContext(TopoContext);
}

interface TopoProviderProps {
  children:    ReactNode;
  topologyMap: TopologyMap | null;
}

export function TopoProvider({ children, topologyMap }: TopoProviderProps) {
  return (
    <TopoContext.Provider value={{ topologyMap }}>
      {children}
    </TopoContext.Provider>
  );
}
