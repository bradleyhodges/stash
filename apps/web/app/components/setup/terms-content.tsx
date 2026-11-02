import Link from "@/lib/link";

export const TermsContent = () => {
    return (
        <div className="px-7 py-5 text-[14px] leading-[1.32857] text-[#71717b]">
            <div className="space-y-4 [&_strong]:font-semibold [&_strong]:text-foreground">
                <div className="space-y-4">
                    <div className="space-y-1">
                        <div className="space-y-1">
                            <p>
                                <strong>Advice is not Financial Advice</strong>
                            </p>

                            <div className="space-y-2">
                                <p>
                                    Stash is not a financial advice product. It
                                    is a tool for you to use to help you
                                    understand your assets and liabilities, and
                                    make decisions about your finances.
                                </p>
                                <p>
                                    Any information or guidance provided by
                                    Stash is for general information only. It
                                    should not be taken as constituting
                                    professional advice, and it is not a
                                    replacement for professional advice.{" "}
                                </p>
                                <p>
                                    Stash is an open-source project maintained
                                    by the community, many of whom are not
                                    financial advisors or otherwise qualified in
                                    finance. Additionally, Stash does not hold
                                    an Australian Financial Services Licence
                                    (AFSL) and cannot deal in financial products
                                    (such as buying, selling, issuing,
                                    disposing, or transferring of financial
                                    products or assets).
                                </p>
                                <p>
                                    You should consider seeking independent
                                    legal, financial, taxation, or other advice
                                    to check how information and outputs from
                                    Stash relate to your unique circumstances.
                                </p>
                                <p>
                                    The calculators and tools in Stash are
                                    provided for your information and to
                                    illustrate scenarios. The results should not
                                    be taken as a substitute for professional
                                    advice. Stash may make mistakes and
                                    therefore you must perform your own due
                                    diligence to validate and confirm outputs.
                                    All "optimisations", recommendations, and
                                    considerations must be verified by you. You
                                    are responsible for your own financial
                                    decisions, even where they may be influenced
                                    or informed by the information presented to
                                    you in Stash.
                                </p>
                                <p>
                                    Any tax estimations, suggestions, or
                                    deduction summaries are general estimations
                                    at best, are non-specific, and may not have
                                    taken into account your complete financial
                                    and legal circumstances. They are not to be
                                    used or taken as tax advice. Please do your
                                    own research and see a tax professional.
                                </p>
                                <p>
                                    All reasonable care has been taken in
                                    preparing and designing the calculators and
                                    tools; however, Bradley Hodges and Stash
                                    maintainers provide no warranties and makes
                                    no representation that the information
                                    provided by the calculators and tools is
                                    appropriate for your particular
                                    circumstances or indicates you should follow
                                    a particular course of action.
                                </p>
                            </div>
                        </div>
                    </div>

                    <div className="space-y-1">
                        <p>
                            <strong>Limitation of Liability</strong>
                        </p>
                        <div className="space-y-2">
                            <p>
                                Stash is licensed to you on an "as is" and "as
                                available" basis, without any warranties of any
                                kind; whether that may be express, or implied.
                                Bradley Hodges (the creator of Stash), and the
                                Stash maintainers shall not be liable for
                                direct, indirect, incidental, consequential, or
                                punitive losses, damages, or other liabilities
                                arising from user interactions with Stash.
                            </p>
                            <p>
                                We disclaim all warranties, including, but not
                                limited to, the warranties of merchantability,
                                fitness for a particular purpose, and
                                non-infringement.
                            </p>
                        </div>
                    </div>

                    <div className="space-y-1">
                        <p>
                            <strong>Use of Licensed Work</strong>
                        </p>
                        <div className="space-y-2">
                            <p>
                                Stash is an open-source project licensed to you
                                under the{" "}
                                <Link href="https://github.com/bradleyhodges/stash/blob/master/LICENSE">
                                    AGPL-3.0 license
                                </Link>
                                . You are free to use, modify, and distribute
                                Stash, but you must do so under the terms of the
                                license.
                            </p>
                            <p>By installing Stash, you acknowledge that:</p>
                        </div>
                        <ul className="list-disc pl-6">
                            <li>
                                you have read, understood, and agree to the
                                terms of the AGPL-3.0 license; and
                            </li>
                            <li>
                                this instance of Stash is, by it's nature, a
                                copy of the Stash project, licensed to you under
                                the terms of the license; and
                            </li>
                            <li>
                                as a third-party copy of the Stash project, it
                                is not an official product of Stash; and
                            </li>
                            <li>
                                any decision you make based on the information
                                provided presented to you in this instance is
                                information which may not be accurate or up to
                                date.
                            </li>
                        </ul>
                    </div>

                    <div className="space-y-1">
                        <p>
                            <strong>Content Usage and Restrictions</strong>
                        </p>
                        <p>
                            The Stash logo, "Stash Pro" branding, and other
                            original content is protected by intellectual
                            property laws. You may not reproduce, distribute,
                            modify, create derivative works, or commercially
                            exploit any content without explicit written
                            permission from the Stash maintainers, except where
                            otherwise permitted by the{" "}
                            <Link href="https://github.com/bradleyhodges/stash/blob/master/LICENSE">
                                AGPL-3.0 license
                            </Link>{" "}
                            and by applicable law.
                        </p>
                    </div>

                    <div className="space-y-1">
                        <p>
                            <strong>Governing Law</strong>
                        </p>
                        <p>
                            These terms are governed by the laws of Western
                            Australia, without regard to conflict of law
                            principles.
                        </p>
                    </div>

                    <div className="space-y-1">
                        <p>
                            <strong>Acceptance of Terms</strong>
                        </p>
                        <p>
                            By completing the setup process and/or using Stash,
                            you accept these terms, and acknowledge that Stash
                            accepts no liability for any loss or damage caused
                            by your use of Stash, or the decisions you make
                            based on the information provided by Stash.
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
};
