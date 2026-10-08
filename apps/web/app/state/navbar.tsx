import { create } from "zustand";

export const useNavbarState = create<NavbarState>((set) => ({
    isMessageBarVisible: false,
    setIsMessageBarVisible: (isMessageBarVisible) =>
        set({ isMessageBarVisible }),
}));

export type NavbarState = {
    isMessageBarVisible: boolean;
    setIsMessageBarVisible: (isMessageBarVisible: boolean) => void;
};
