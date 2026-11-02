import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";

import { SetupAccessGate } from "@/app/components/setup/access-gate";
import { MeshGradient } from "@/app/components/setup/background/gradient";
import { Grid01 } from "@/app/components/setup/background/grid";

import { Greeting } from "./(components)/greeting";
import { RandomQuote } from "./(components)/random-quote";
import { LoginForm } from "./(components)/sign-in";
import { StashLogo, StashLogoMobile } from "./(components)/stash-logo";

export const metadata: Metadata = createMetadata({
    title: "Sign in to Stash",
    description: "Enter your Stash username and password to continue.",
});

const DASHBOARD_PATH = "/dashboard";

export const Page = () => {
    return (
        <div className="relative z-1 flex min-h-svh bg-white dark:bg-gray-900">
            <div className="relative flex h-screen w-full flex-col justify-center sm:p-0 lg:flex-row dark:bg-gray-900">
                <main className="flex w-full flex-1 flex-col p-6 lg:w-2/3 lg:p-0">
                    <StashLogoMobile className="mx-auto mb-9 lg:hidden!" />

                    <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center lg:py-10">
                        <div>
                            <div className="mb-5 sm:mb-8">
                                <Greeting />

                                <p className="text-center text-base text-gray-500 lg:text-left dark:text-white/60">
                                    Enter your Stash username and password to
                                    continue.
                                </p>
                            </div>

                            <div>
                                <SetupAccessGate mode="auth">
                                    <LoginForm callbackUrl={DASHBOARD_PATH} />
                                </SetupAccessGate>
                            </div>
                        </div>
                    </div>
                </main>

                <aside className="pointer-events-none relative hidden size-full items-center bg-primary-800 lg:grid lg:w-1/3 dark:bg-white/5">
                    <div className="z-1 flex size-full items-center justify-center">
                        <div className="absolute inset-0 top-0 right-0 bottom-0 left-0 -z-5 size-full">
                            <MeshGradient className="bg-white" />
                        </div>

                        <div className="absolute top-0 right-0 -z-1 w-full max-w-62.5 xl:max-w-112.5 rtl:right-auto rtl:left-0 rtl:-scale-x-100">
                            <Grid01 />
                        </div>
                        <div className="absolute bottom-0 left-0 -z-1 w-full max-w-62.5 rotate-180 xl:max-w-112.5 rtl:right-0 rtl:left-auto rtl:-scale-x-100">
                            <Grid01 />
                        </div>

                        <div className="flex h-full max-w-sm flex-col items-center justify-between">
                            <div className="flex h-full flex-1 flex-col items-center justify-center">
                                <StashLogo />
                            </div>

                            <div className="relative flex h-12 max-h-12 min-h-12 w-full shrink-0 grow-0 items-center justify-center overflow-visible text-center md:pb-12">
                                <RandomQuote />
                            </div>
                        </div>
                    </div>
                </aside>
            </div>
        </div>
    );
};

export default Page;
