import { create } from "zustand";

interface SetupStore {
    currentStep: number;
    previousStep: number | null;
    setCurrentStep: (step: number) => void;
    hideFooter: boolean;
    hideStepper: boolean;
    validationAttempt: number;
    transitionDirection: "forward" | "back";
    hasReadFinancialAdvice: boolean;
    nextButtonDisabled: boolean;
    setPreviousStep: (step: number | null) => void;
    setTransitionDirection: (direction: "forward" | "back") => void;
    setHideFooter: (hide: boolean) => void;
    setHideStepper: (hide: boolean) => void;
    recordValidationAttempt: () => void;
    setHasReadFinancialAdvice: (hasRead: boolean) => void;
    setNextButtonDisabled: (disabled: boolean) => void;
}

export const useSetupStore = create<SetupStore>((set) => ({
    currentStep: 1,
    hideFooter: true,
    hideStepper: true,
    validationAttempt: 0,
    transitionDirection: "forward",
    hasReadFinancialAdvice: false,
    nextButtonDisabled: false,
    previousStep: null,
    setCurrentStep: (step: number) => set({ currentStep: step }),
    setTransitionDirection: (direction: "forward" | "back") =>
        set({ transitionDirection: direction }),
    setHideFooter: (hide: boolean) => set({ hideFooter: hide }),
    setHideStepper: (hide: boolean) => set({ hideStepper: hide }),
    recordValidationAttempt: () =>
        set((state) => ({
            validationAttempt: state.validationAttempt + 1,
        })),
    setHasReadFinancialAdvice: (hasRead: boolean) =>
        set({ hasReadFinancialAdvice: hasRead }),
    setNextButtonDisabled: (disabled: boolean) =>
        set({ nextButtonDisabled: disabled }),
    setPreviousStep: (step: number | null) => set({ previousStep: step }),
}));
