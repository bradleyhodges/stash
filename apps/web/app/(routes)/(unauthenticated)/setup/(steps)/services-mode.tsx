"use client";

import StashIconColour from "@repo/design-system/branding/stash/icon@colour.svg";
import StashIconWhite from "@repo/design-system/branding/stash/icon@white.svg";
import { Badge } from "@repo/design-system/components/badge";
import { proActivationTransportMessage } from "@repo/setup/license";
import { IconSettings, IconSparkles2Filled } from "@tabler/icons-react";
import Image from "next/image";
import { useEffect } from "react";
import { useFormContext } from "react-hook-form";

import { SetupHeading, SetupSubHeading } from "@/app/components/setup/heading";
import type { FormSchema } from "@/app/schemas/setup/form";
import { useSetupStore } from "@/app/state/setup";
import { useSecureOrigin } from "@/lib/setup/use-secure-origin";

export const ServicesModeStep = () => {
    const { setNextButtonDisabled, setCurrentStep, setPreviousStep } =
        useSetupStore();
    const { setValue } = useFormContext<FormSchema>();
    const secureOrigin = useSecureOrigin();

    useEffect(() => {
        setNextButtonDisabled(true);

        return () => setNextButtonDisabled(false);
    }, [setNextButtonDisabled]);

    return (
        <div className="flex flex-col gap-3 pb-6">
            <div className="flex flex-col gap-4 px-8 py-6 pb-0">
                <div className="flex flex-col px-4 pt-3 pb-5">
                    <SetupHeading>Pro, or no?</SetupHeading>

                    <SetupSubHeading className="mt-2">
                        Choose the path that works best for you. Stash connects
                        to a handful of outside services for data enrichment.
                        Pro looks after all of that for you. You can always
                        change your mind later, either way.
                    </SetupSubHeading>
                </div>
            </div>

            <div className="flex flex-col gap-4 pb-1">
                <div className="w-full px-6">
                    <button
                        type="button"
                        disabled={!secureOrigin}
                        className="group relative flex w-full cursor-pointer! flex-row items-start gap-4 rounded-xl border-2 border-primary bg-primary/5 px-4.5 py-4 text-left [box-shadow:0_0_25px_5px_rgba(17,77,247,0.1)] transition-[background-color,box-shadow,scale] duration-200 outline-none hover:scale-101 hover:bg-white hover:[box-shadow:0_0_25px_15px_rgba(17,77,247,0.1)]"
                        onClick={() => {
                            setValue("servicesMode", "stash-pro");
                            setCurrentStep(97);
                            setPreviousStep(6);
                        }}
                    >
                        <div className="relative flex size-13 shrink-0 flex-row items-center justify-center rounded-lg border border-primary-300/30 bg-white/40 transition-colors duration-200 group-hover:border-primary group-hover:bg-primary">
                            <Image
                                src={StashIconColour}
                                alt="Stash icon"
                                width={100}
                                height={100}
                                className="absolute inset-0 size-6 translate-x-[calc(50%+1px)] translate-y-[calc(50%+1px)] transition-opacity duration-200 group-hover:opacity-0"
                            />
                            <Image
                                src={StashIconWhite}
                                alt="Stash icon"
                                width={100}
                                height={100}
                                className="absolute inset-0 size-6 translate-x-[calc(50%+1px)] translate-y-[calc(50%+1px)] opacity-0 transition-opacity group-hover:opacity-100"
                            />
                        </div>

                        <div className="flex flex-col gap-0.5">
                            <div className="flex flex-row items-center gap-1 text-[16px] leading-none font-bold text-black">
                                <span>Stash Pro</span>
                                <Badge className="bg-primary/10 text-[11px] font-semibold text-primary">
                                    <IconSparkles2Filled />
                                    Recommended
                                </Badge>
                            </div>

                            <p className="text-sm leading-4 font-normal text-gray-500">
                                Skip most of the manual work and set up
                                instantly with no API keys required, encrypted
                                remote backups, and more.
                            </p>
                        </div>
                    </button>
                    {!secureOrigin && (
                        <p role="alert" className="mt-2 text-sm">
                            {proActivationTransportMessage}
                        </p>
                    )}
                </div>

                <div className="relative flex flex-row items-center justify-center gap-2 before:absolute before:top-1/2 before:left-0 before:z-0 before:h-px before:w-full before:bg-gray-200/80 before:content-['']">
                    <span className="relative z-5 bg-white px-2 text-xs font-medium text-gray-400">
                        or
                    </span>
                </div>

                <div className="w-full px-6">
                    <button
                        type="button"
                        className="group relative flex w-full cursor-pointer! flex-row items-start gap-4 rounded-xl border-2 border-gray-200 bg-white px-4.5 py-4 text-left transition-[background-color,box-shadow,scale] outline-none hover:scale-101 hover:bg-white hover:shadow-xl hover:shadow-gray-700/5"
                        onClick={() => {
                            setValue("servicesMode", "manual");
                            setCurrentStep(98);
                            setPreviousStep(6);
                        }}
                    >
                        <div className="flex size-13 shrink-0 flex-row items-center justify-center rounded-lg border border-gray-100 bg-gray-100 transition-colors duration-200 group-hover:border-gray-200/80 group-hover:bg-gray-200/80">
                            <IconSettings
                                stroke={2}
                                className="size-7 text-gray-500 transition-colors duration-200 group-hover:text-gray-700"
                            />
                        </div>

                        <div className="flex flex-col gap-0.75">
                            <div className="text-[16px] leading-none font-bold text-black">
                                Manual setup
                            </div>

                            <p className="text-sm leading-4 font-normal text-gray-500">
                                Configure and manage your own integration API
                                keys, service providers, and backups. You can
                                switch to Stash Pro later.
                            </p>
                        </div>
                    </button>
                </div>
            </div>
        </div>
    );
};
