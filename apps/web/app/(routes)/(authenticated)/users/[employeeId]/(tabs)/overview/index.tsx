import HiBoboLogoColour from "@repo/design-system/branding/services/hibob/logo@colour.svg";
import { LayerCard } from "@repo/design-system/components/kumo/components/layer-card";
import { RelativeTimestamp } from "@repo/design-system/components/time/relative-timestamp";
import { Timestamp } from "@repo/design-system/components/time/timestamp";
import TeamsIcon from "@repo/design-system/img/teams_icon@colour.svg";
import {
    IconBriefcase,
    IconDatabaseImport,
    IconFingerprint,
    IconHistory,
    IconMailbox,
    IconSitemap,
    IconUser,
    IconUsersGroup,
} from "@tabler/icons-react";
import dayjs from "dayjs";
import Image from "next/image";
import { getCountryName } from "@/app/utils/getCountryName";
import type { Employee } from "@/app/utils/getEmployeeFromId";
import { ActivateTextTruncateScroll } from "@/lib/activateTextTruncateScroll";
import { Link } from "@/lib/link";
import { CardRow } from "../../(components)/card-row";
import { SlideTarget } from "../../(components)/slide-target";
import { TabPanel } from "../../(components)/tab-panel";
import { AppointmentHistory } from "./(components)/appointment-history";
import { EmployeeCompany } from "./(components)/company";
import { ContactNumber } from "./(components)/contact-number";
import { EmploymentStatus } from "./(components)/employment-status";
import { LastUpdated } from "./(components)/last-updated";
import { Manager } from "./(components)/manager";
import { Position } from "./(components)/position";
import { SiteMap } from "./(components)/site-map";
import { TeamName } from "./(components)/team-name";

export const OverviewTab = ({ employee }: { employee: Employee }) => {
    return (
        <TabPanel value="overview">
            <div className="grid w-full grid-cols-1 items-stretch gap-6 2xl:grid-cols-3">
                {/* Column 1 */}
                <div className="flex flex-col gap-6">
                    {/* Basic Information */}
                    <SlideTarget candidate={0}>
                        <LayerCard>
                            <LayerCard.Secondary
                                icon={IconUser}
                                iconClassName="mt-0.5"
                            >
                                Basic Information
                            </LayerCard.Secondary>

                            <LayerCard.Primary className="gap-0 p-0!">
                                <div className="grid grid-cols-1 2xl:grid-cols-2 2xl:divide-x 2xl:divide-kumo-hairline">
                                    <CardRow
                                        label="First Name"
                                        value={employee.FirstName}
                                    />
                                    <CardRow
                                        label="Last Name"
                                        value={employee.LastName}
                                    />
                                </div>
                                <CardRow
                                    label="Date of Birth"
                                    value={
                                        <span className="flex items-center gap-1">
                                            <span className="select-text">
                                                <Timestamp
                                                    value={employee.BirthDate}
                                                    preset="date"
                                                />
                                            </span>

                                            <span className="text-gray-500">
                                                (age{" "}
                                                {dayjs().diff(
                                                    dayjs(employee.BirthDate),
                                                    "year",
                                                )}
                                                )
                                            </span>
                                        </span>
                                    }
                                />
                                <CardRow
                                    label="Contact Number"
                                    value={
                                        <ContactNumber
                                            phoneNumber={
                                                employee.PersonalMobile
                                            }
                                            countryCode={employee.CountryCode}
                                        />
                                    }
                                />
                            </LayerCard.Primary>
                        </LayerCard>
                    </SlideTarget>

                    {/* Contact Information */}
                    <SlideTarget candidate={1}>
                        <LayerCard>
                            <LayerCard.Secondary
                                icon={IconMailbox}
                                iconClassName="mt-0.5"
                            >
                                Contact Information
                            </LayerCard.Secondary>

                            <LayerCard.Primary className="gap-0 p-0!">
                                <CardRow
                                    label="Work Email"
                                    value={
                                        <Link
                                            href={`mailto:${employee.WorkEmail}`}
                                            className="inline-flex! select-text! w-fit! font-semibold text-inherit transition-all hover:text-blue-600"
                                        >
                                            {employee.WorkEmail}
                                        </Link>
                                    }
                                />
                                <div className="grid grid-cols-1 2xl:grid-cols-7 2xl:divide-x 2xl:divide-kumo-hairline">
                                    <CardRow
                                        label="Work Phone"
                                        value={
                                            <ContactNumber
                                                phoneNumber={employee.WorkPhone}
                                                countryCode={
                                                    employee.Site.CountryCode
                                                }
                                            />
                                        }
                                        className="col-span-3"
                                    />
                                    <CardRow
                                        label="Extension"
                                        value={
                                            employee.PrimaryExtension?.toString() ??
                                            ""
                                        }
                                        className="col-span-2"
                                    />
                                    <CardRow
                                        label="MS Teams"
                                        value={
                                            <Link
                                                href={`msteams://teams.microsoft.com/l/chat/0/0?tenantId=b1a55f77-e08f-4fd7-a5b9-1b0016488844&users=${encodeURIComponent(employee.WorkEmail)}`}
                                                className="inline-flex! w-fit! gap-2 font-semibold text-[#3a38b8] transition-all hover:text-blue-600"
                                            >
                                                <Image
                                                    src={TeamsIcon}
                                                    className="h-4 w-auto"
                                                    alt="Microsoft Teams"
                                                />
                                                <span>Message</span>
                                            </Link>
                                        }
                                        className="col-span-2"
                                    />
                                </div>
                            </LayerCard.Primary>
                        </LayerCard>
                    </SlideTarget>

                    {/* Team Information */}
                    <SlideTarget candidate={2}>
                        <LayerCard>
                            <LayerCard.Secondary
                                icon={IconUsersGroup}
                                iconClassName="mt-0.5"
                            >
                                Current Team
                            </LayerCard.Secondary>

                            <LayerCard.Primary className="gap-0 p-0!">
                                <TeamName
                                    teamName={employee.Team.Description}
                                    teamAvatar={employee.Team.Avatar}
                                    teamEmail={employee.Team.ExchangeDLAddress}
                                    teamId={employee.Team.ID}
                                />
                            </LayerCard.Primary>
                        </LayerCard>
                    </SlideTarget>
                </div>

                {/* Column 2 */}
                <div className="flex flex-col gap-6">
                    {/* Employment Information */}
                    <SlideTarget candidate={3}>
                        <LayerCard>
                            <LayerCard.Secondary
                                icon={IconBriefcase}
                                iconClassName="mt-0.5"
                            >
                                Employment Information
                            </LayerCard.Secondary>

                            <LayerCard.Primary className="gap-0 p-0!">
                                <CardRow
                                    label="Employment Status"
                                    value={
                                        <EmploymentStatus employee={employee} />
                                    }
                                />

                                <div className="grid grid-cols-1 2xl:grid-cols-2 2xl:divide-x 2xl:divide-kumo-hairline">
                                    <CardRow
                                        label="Start Date"
                                        value={
                                            <Timestamp
                                                value={employee.StartDate}
                                                preset="date"
                                                plain
                                            />
                                        }
                                    />
                                    <CardRow
                                        label="Termination Date"
                                        value={
                                            <Timestamp
                                                value={employee.TerminationDate}
                                                preset="date"
                                                plain
                                                fallback={
                                                    <span className="pt-0.5 text-gray-500 text-xs leading-none">
                                                        N/A
                                                    </span>
                                                }
                                            />
                                        }
                                    />
                                </div>

                                {/* <CardRow
                                label="Tenure"
                                value={
                                    <Tenure startDate={employee.StartDate} />
                                }
                            /> */}
                            </LayerCard.Primary>
                        </LayerCard>
                    </SlideTarget>

                    {/* Position Information */}
                    <SlideTarget candidate={4}>
                        <LayerCard>
                            <LayerCard.Secondary
                                icon={IconSitemap}
                                iconClassName="mt-0.5"
                            >
                                Position Information
                            </LayerCard.Secondary>

                            <LayerCard.Primary className="gap-0 p-0!">
                                <CardRow
                                    label="Current Job Title"
                                    value={
                                        <Position
                                            firstName={employee.FirstName}
                                            position={
                                                employee.JobTitle.Description
                                            }
                                            isManager={employee.IsSupervisor}
                                            isVIP={employee.IsVIP}
                                        />
                                    }
                                />

                                <div className="grid grid-cols-1 2xl:grid-cols-2 2xl:divide-x 2xl:divide-kumo-hairline">
                                    <CardRow
                                        label="Business Unit"
                                        value={
                                            <div className="flex flex-row items-center gap-1.5">
                                                <div className="w-fit select-text rounded-md bg-gray-200/70 px-2 py-1 font-semibold text-gray-600 text-xs leading-none">
                                                    {employee.BusinessUnit.ID?.toString()}
                                                </div>
                                                <p className="-mt-1 select-text truncate font-medium text-truncate-scroll">
                                                    {
                                                        employee.BusinessUnit
                                                            .Description
                                                    }
                                                </p>
                                            </div>
                                        }
                                    />

                                    <CardRow
                                        label="Department"
                                        value={
                                            <div className="flex flex-row items-center gap-1.5">
                                                <div className="w-fit shrink-0 select-text rounded-md bg-gray-200/70 px-2 py-1 font-semibold text-gray-600 text-xs leading-none">
                                                    {employee.Department.ID?.toString()}
                                                </div>
                                                <p className="-mt-1 select-text truncate font-medium text-truncate-scroll">
                                                    {
                                                        employee.Department
                                                            .Description
                                                    }
                                                </p>
                                            </div>
                                        }
                                    />
                                </div>

                                <CardRow
                                    label="Supervisor"
                                    value={
                                        <Manager manager={employee.Manager} />
                                    }
                                />

                                <CardRow
                                    label="Cost Centre"
                                    value={
                                        <div className="flex flex-row items-center gap-1.5">
                                            <div className="w-fit shrink-0 select-text rounded-md bg-gray-200/70 px-2 py-1 font-semibold text-gray-600 text-xs leading-none">
                                                {employee.CostCentre.Code?.toString()}
                                                —{employee.CostCentre.Segment}
                                            </div>
                                            <p className="-mt-1 select-text truncate text-truncate-scroll">
                                                {
                                                    employee.CostCentre
                                                        .Description
                                                }
                                            </p>
                                        </div>
                                    }
                                />
                            </LayerCard.Primary>
                        </LayerCard>
                    </SlideTarget>

                    {/* Appointment History */}
                    <SlideTarget candidate={5}>
                        <LayerCard>
                            <LayerCard.Secondary
                                icon={IconHistory}
                                iconClassName="mt-0.5"
                            >
                                Appointment History
                            </LayerCard.Secondary>

                            <LayerCard.Primary className="gap-0 p-0!">
                                <AppointmentHistory />
                            </LayerCard.Primary>
                        </LayerCard>
                    </SlideTarget>
                </div>

                {/* Column 3 */}
                <div className="flex flex-col gap-6">
                    {/* Work Location */}
                    <SlideTarget candidate={6}>
                        <LayerCard>
                            <LayerCard.Secondary
                                icon={IconUser}
                                iconClassName="mt-0.5"
                            >
                                Work Location
                            </LayerCard.Secondary>

                            <LayerCard.Primary className="gap-0 p-0!">
                                <SiteMap
                                    Site={employee.Site}
                                    className="h-48 w-full text-xs"
                                />

                                <div className="flex w-full flex-row items-center justify-between gap-2 border-kumo-hairline border-b px-5 py-3.5">
                                    <CardRow
                                        label="Employing Entity"
                                        value={employee.Company.Description}
                                        className="w-auto border-0 p-0"
                                    />

                                    <EmployeeCompany
                                        companyDescription={
                                            employee.Company.Description
                                        }
                                        className="h-4 w-auto"
                                    />
                                </div>

                                <CardRow
                                    label="Site Name"
                                    value={
                                        <div className="flex flex-row items-center gap-1.5 leading-4">
                                            <div className="w-fit shrink-0 select-text rounded-md bg-gray-200/70 px-2 py-1 align-middle font-semibold text-gray-600 text-xs leading-none">
                                                {employee.Site.ID?.toString()}
                                            </div>
                                            <p className="-mt-1 select-text truncate font-medium text-truncate-scroll">
                                                {employee.Site.Description}
                                            </p>
                                        </div>
                                    }
                                />

                                <CardRow
                                    label="Address"
                                    value={
                                        <div className="select-text leading-4!">
                                            {[
                                                employee.Site.AddressLine1,
                                                employee.Site.AddressLine2,
                                                [
                                                    employee.Site.City,
                                                    employee.Site.State,
                                                    employee.Site.Postcode,
                                                ]
                                                    .filter(Boolean)
                                                    .join(" "),

                                                getCountryName(
                                                    employee.Site.CountryCode,
                                                ),
                                            ]
                                                .filter(Boolean)
                                                .map((item, index) => (
                                                    <span
                                                        className="block w-full truncate text-truncate-scroll leading-4"
                                                        // biome-ignore lint/suspicious/noArrayIndexKey: This is necessary as we don't have any other unique key to use
                                                        key={index}
                                                    >
                                                        {item}
                                                        {index <
                                                            [
                                                                employee.Site
                                                                    .AddressLine1,
                                                                employee.Site
                                                                    .AddressLine2,
                                                            ].filter(Boolean)
                                                                .length -
                                                                1 && <br />}
                                                    </span>
                                                ))}
                                        </div>
                                    }
                                />
                            </LayerCard.Primary>
                        </LayerCard>
                    </SlideTarget>

                    {/* Employee Identifiers */}
                    <SlideTarget candidate={7}>
                        <LayerCard>
                            <LayerCard.Secondary
                                icon={IconFingerprint}
                                iconClassName="mt-0.5"
                            >
                                Unique Identifiers
                            </LayerCard.Secondary>

                            <LayerCard.Primary className="gap-0 p-0!">
                                <div className="grid grid-cols-1 2xl:grid-cols-2 2xl:divide-x 2xl:divide-kumo-hairline">
                                    <CardRow
                                        label="Employee ID"
                                        value={employee.ID.toString()}
                                    />
                                    <CardRow
                                        label="Employee Code"
                                        value={employee.EmployeeCode.toString()}
                                    />
                                </div>
                            </LayerCard.Primary>
                        </LayerCard>
                    </SlideTarget>

                    {/* Record Status */}
                    <SlideTarget candidate={8}>
                        <LayerCard>
                            <LayerCard.Secondary
                                icon={IconDatabaseImport}
                                iconClassName="mt-0.5"
                            >
                                Record Status
                            </LayerCard.Secondary>

                            <LayerCard.Primary className="gap-0 p-0!">
                                <div className="grid grid-cols-1 2xl:grid-cols-2 2xl:divide-x 2xl:divide-kumo-hairline">
                                    <CardRow
                                        label="Created Date"
                                        value={
                                            <RelativeTimestamp
                                                value={employee.CreatedAt}
                                            />
                                        }
                                    />
                                    <CardRow
                                        label="Last Modified"
                                        value={
                                            <RelativeTimestamp
                                                value={employee.ModifiedAt}
                                            />
                                        }
                                    />
                                </div>
                                <CardRow
                                    label={
                                        <div className="flex flex-row items-center justify-between gap-1.5">
                                            <p className="font-semibold text-gray-700 leading-none">
                                                Last Sync with Authoritative
                                                Source
                                            </p>

                                            <Image
                                                src={HiBoboLogoColour}
                                                quality={100}
                                                alt="Hi Bob"
                                                width={16}
                                                height={16}
                                                className="h-4 w-auto"
                                            />
                                        </div>
                                    }
                                    value={
                                        <RelativeTimestamp
                                            value={employee.LastSyncedAt}
                                        />
                                    }
                                />
                            </LayerCard.Primary>
                        </LayerCard>
                    </SlideTarget>

                    <SlideTarget candidate={9}>
                        <LastUpdated
                            lastUpdated={new Date().toISOString()}
                            isUpdating={false}
                            className="text-justify tabular-nums"
                        />
                    </SlideTarget>
                </div>
            </div>

            <ActivateTextTruncateScroll />
        </TabPanel>
    );
};
