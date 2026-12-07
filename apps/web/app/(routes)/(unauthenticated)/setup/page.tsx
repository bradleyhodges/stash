import "animate.css";
import StashLogoBlack from "@repo/design-system/branding/stash/logo@white.svg";
import { ScrollArea } from "@repo/design-system/components/scroll-area";
import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";
import Image from "next/image";
import { SetupSteps } from "@/app/components/setup";
import { SetupBackground } from "@/app/components/setup/background";
import { SetupFooter } from "@/app/components/setup/footer";

import { SetupForm } from "./form";

export const metadata: Metadata = createMetadata({
    title: "Setup your Stash server",
    description: "",
});

export const Page = () => {
    return (
        <div className="relative z-1 flex min-h-svh bg-surface-secondary dark:bg-gray-900">
            <SetupBackground />

            <div className="relative z-10 flex h-screen w-full flex-col items-center justify-center gap-7 p-2 sm:pb-12">
                <Image
                    src={StashLogoBlack}
                    alt="Stash"
                    className="drop-shadow-logo mt-6 h-8 w-auto shrink-0 dark:invert"
                />

                <div className="relative flex h-auto w-full max-w-132 shrink-0 grow-0 flex-col items-stretch rounded-2xl border bg-white text-slate-950 shadow-xs/5 not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-2xl)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)] dark:before:shadow-[0_-1px_--theme(--color-white/6%)]">
                    <SetupForm>
                        <ScrollArea className="relative flex h-auto max-h-200 min-h-0 w-full flex-col">
                            <SetupSteps />
                        </ScrollArea>

                        <SetupFooter />
                    </SetupForm>
                </div>
            </div>
        </div>
    );
};

export default Page;
