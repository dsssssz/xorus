import { createContext, useContext } from "react";

// A missing handler means the action can proceed to its other eligibility checks.
export const ParentConsent = createContext<(() => void) | null>(null);
export const useParentConsent = () => useContext(ParentConsent);
