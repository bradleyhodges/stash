"use client";

import { Spinner } from "@repo/design-system/components/spinner";
import { ScrollArea } from "@repo/design-system/components/ui/scroll-area";
import { RelativeTimestamp } from "@repo/design-system/components/time/relative-timestamp";
import { Timestamp } from "@repo/design-system/components/time/timestamp";
import { useTimeZone } from "@repo/design-system/components/time/timezone-provider";
import { formatTimestamp } from "@repo/design-system/lib/time/format";
import { parseTemporal } from "@repo/design-system/lib/time/parse";
import {
    Timeline,
    TimelineContent,
    TimelineDate,
    TimelineHeader,
    TimelineIndicator,
    TimelineItem,
    TimelineSeparator,
    TimelineTitle,
} from "@repo/design-system/components/ui/timeline";
import { cn } from "@repo/design-system/lib/utils";
import {
    IconArrowCapsule,
    IconArrowMergeLeft,
    IconArrowNarrowDown,
    IconArrowNarrowDownDashed,
    IconArrowRampRight2,
    IconBrandSketch,
    IconScript,
    IconSparkles2,
    IconTagsChevronUp,
    IconTransfer,
    IconZoomQuestion,
    type TablerIcon,
} from "@tabler/icons-react";
import { useEffect, useState } from "react";

const _ChangeTypeOptions = [
    "Secondment extension",
    "New Employee",
    "Department transfer",
    "Stepdown",
    "Secondment",
    "Intercompany transfer",
    "Fix Initial System Setup",
    "Transfer",
    "Transfer - roster opt In",
    "Rehired",
    "Training completion - transfer",
    "Team change",
    "Manager change",
    "End of secondment",
    "Initial System Set-up",
    "Transfer - roster opt out",
    "Promotion",
    "Cost Centre Change",
    "Site Transfer",
    "Other",
    "New Position",
    "Contractor moved to permanent",
];

const isLike = (string: string, search: string) => {
    const makeNormalized = (str: string) => {
        return (
            str
                .toLowerCase()
                // Remove double spaces
                .replace(/\s+/g, " ")
                // Remove spaces at the beginning and end
                .trim()
                // Convert to lowercase
                .toLowerCase()
                // Remove special characters
                .replace(/[^a-zA-Z0-9\s]/g, "")
        );
    };

    return makeNormalized(string).includes(makeNormalized(search));
};

const DummyData = [
    {
        ID: 1600,
        EmployeeID: 675,
        EffectiveDate: "2018-09-01T00:00:00",
        ChangeType: "Initial System Set-up",
        JobTitleID: 20,
        BusinessUnitID: 6,
        CompanyID: 6,
        CostCentreID: 18,
        DepartmentID: 70,
        SiteID: 7,
        ManagerEmployeeID: 2100,
        CreatedAt: "2026-08-11T09:00:00.000",
        JobTitle: {
            ID: 20,
            Description: "Junior Business Systems Developer",
            SecurityLevelID: 2,
        },
    },
    {
        ID: 1601,
        EmployeeID: 675,
        EffectiveDate: "2018-09-01T00:00:00",
        ChangeType: "New Employee",
        JobTitleID: 20,
        BusinessUnitID: 6,
        CompanyID: 6,
        CostCentreID: 18,
        DepartmentID: 70,
        SiteID: 7,
        ManagerEmployeeID: 2100,
        CreatedAt: "2026-08-11T09:00:00.000",
        JobTitle: {
            ID: 20,
            Description: "Junior Business Systems Developer",
            SecurityLevelID: 2,
        },
    },
    {
        ID: 1602,
        EmployeeID: 675,
        EffectiveDate: "2019-02-04T00:00:00",
        ChangeType: "Team change",
        JobTitleID: 20,
        BusinessUnitID: 6,
        CompanyID: 6,
        CostCentreID: 18,
        DepartmentID: 71,
        SiteID: 7,
        ManagerEmployeeID: 2140,
        CreatedAt: "2026-08-11T09:00:00.000",
        JobTitle: {
            ID: 20,
            Description: "Junior Business Systems Developer",
            SecurityLevelID: 2,
        },
    },
    {
        ID: 1603,
        EmployeeID: 675,
        EffectiveDate: "2019-07-15T00:00:00",
        ChangeType: "Manager change",
        JobTitleID: 20,
        BusinessUnitID: 6,
        CompanyID: 6,
        CostCentreID: 18,
        DepartmentID: 71,
        SiteID: 7,
        ManagerEmployeeID: 2270,
        CreatedAt: "2026-08-11T09:00:00.000",
        JobTitle: {
            ID: 20,
            Description: "Junior Business Systems Developer",
            SecurityLevelID: 2,
        },
    },
    {
        ID: 1604,
        EmployeeID: 675,
        EffectiveDate: "2020-01-06T00:00:00",
        ChangeType: "Training completion - transfer",
        JobTitleID: 24,
        BusinessUnitID: 6,
        CompanyID: 6,
        CostCentreID: 20,
        DepartmentID: 72,
        SiteID: 7,
        ManagerEmployeeID: 2270,
        CreatedAt: "2026-08-11T09:00:00.000",
        JobTitle: {
            ID: 24,
            Description: "Business Systems Developer",
            SecurityLevelID: 2,
        },
    },
    {
        ID: 1605,
        EmployeeID: 675,
        EffectiveDate: "2020-04-20T00:00:00",
        ChangeType: "Department transfer",
        JobTitleID: 24,
        BusinessUnitID: 6,
        CompanyID: 6,
        CostCentreID: 22,
        DepartmentID: 76,
        SiteID: 7,
        ManagerEmployeeID: 2270,
        CreatedAt: "2026-08-11T09:00:00.000",
        JobTitle: {
            ID: 24,
            Description: "Business Systems Developer",
            SecurityLevelID: 2,
        },
    },
    {
        ID: 1606,
        EmployeeID: 675,
        EffectiveDate: "2020-08-03T00:00:00",
        ChangeType: "Cost Centre Change",
        JobTitleID: 24,
        BusinessUnitID: 6,
        CompanyID: 6,
        CostCentreID: 26,
        DepartmentID: 76,
        SiteID: 7,
        ManagerEmployeeID: 2270,
        CreatedAt: "2026-08-11T09:00:00.000",
        JobTitle: {
            ID: 24,
            Description: "Business Systems Developer",
            SecurityLevelID: 2,
        },
    },
    {
        ID: 1607,
        EmployeeID: 675,
        EffectiveDate: "2020-11-09T00:00:00",
        ChangeType: "Site Transfer",
        JobTitleID: 24,
        BusinessUnitID: 6,
        CompanyID: 6,
        CostCentreID: 26,
        DepartmentID: 76,
        SiteID: 9,
        ManagerEmployeeID: 2270,
        CreatedAt: "2026-08-11T09:00:00.000",
        JobTitle: {
            ID: 24,
            Description: "Business Systems Developer",
            SecurityLevelID: 2,
        },
    },
    {
        ID: 1608,
        EmployeeID: 675,
        EffectiveDate: "2021-02-01T00:00:00",
        ChangeType: "Secondment",
        JobTitleID: 27,
        BusinessUnitID: 6,
        CompanyID: 6,
        CostCentreID: 30,
        DepartmentID: 81,
        SiteID: 9,
        ManagerEmployeeID: 2315,
        CreatedAt: "2026-08-11T09:00:00.000",
        JobTitle: {
            ID: 27,
            Description: "Automation Developer",
            SecurityLevelID: 2,
        },
    },
    {
        ID: 1609,
        EmployeeID: 675,
        EffectiveDate: "2021-05-03T00:00:00",
        ChangeType: "Secondment extension",
        JobTitleID: 27,
        BusinessUnitID: 6,
        CompanyID: 6,
        CostCentreID: 30,
        DepartmentID: 81,
        SiteID: 9,
        ManagerEmployeeID: 2315,
        CreatedAt: "2026-08-11T09:00:00.000",
        JobTitle: {
            ID: 27,
            Description: "Automation Developer",
            SecurityLevelID: 2,
        },
    },
    {
        ID: 1610,
        EmployeeID: 675,
        EffectiveDate: "2021-08-02T00:00:00",
        ChangeType: "End of secondment",
        JobTitleID: 24,
        BusinessUnitID: 6,
        CompanyID: 6,
        CostCentreID: 26,
        DepartmentID: 76,
        SiteID: 9,
        ManagerEmployeeID: 2270,
        CreatedAt: "2026-08-11T09:00:00.000",
        JobTitle: {
            ID: 24,
            Description: "Business Systems Developer",
            SecurityLevelID: 2,
        },
    },
    {
        ID: 1611,
        EmployeeID: 675,
        EffectiveDate: "2022-02-21T00:00:00",
        ChangeType: "Promotion",
        JobTitleID: 34,
        BusinessUnitID: 6,
        CompanyID: 6,
        CostCentreID: 22,
        DepartmentID: 76,
        SiteID: 7,
        ManagerEmployeeID: 2270,
        CreatedAt: "2026-08-11T09:00:00.000",
        JobTitle: {
            ID: 34,
            Description: "Senior Automation Developer",
            SecurityLevelID: 2,
        },
    },
    {
        ID: 1612,
        EmployeeID: 675,
        EffectiveDate: "2022-07-04T00:00:00",
        ChangeType: "Transfer",
        JobTitleID: 34,
        BusinessUnitID: 8,
        CompanyID: 6,
        CostCentreID: 35,
        DepartmentID: 84,
        SiteID: 7,
        ManagerEmployeeID: 2400,
        CreatedAt: "2026-08-11T09:00:00.000",
        JobTitle: {
            ID: 34,
            Description: "Senior Automation Developer",
            SecurityLevelID: 2,
        },
    },
    {
        ID: 1613,
        EmployeeID: 675,
        EffectiveDate: "2022-09-12T00:00:00",
        ChangeType: "Transfer - roster opt In",
        JobTitleID: 34,
        BusinessUnitID: 8,
        CompanyID: 6,
        CostCentreID: 35,
        DepartmentID: 84,
        SiteID: 7,
        ManagerEmployeeID: 2400,
        CreatedAt: "2026-08-11T09:00:00.000",
        JobTitle: {
            ID: 34,
            Description: "Senior Automation Developer",
            SecurityLevelID: 2,
        },
    },
    {
        ID: 1614,
        EmployeeID: 675,
        EffectiveDate: "2023-01-16T00:00:00",
        ChangeType: "Transfer - roster opt out",
        JobTitleID: 34,
        BusinessUnitID: 8,
        CompanyID: 6,
        CostCentreID: 35,
        DepartmentID: 84,
        SiteID: 7,
        ManagerEmployeeID: 2400,
        CreatedAt: "2026-08-11T09:00:00.000",
        JobTitle: {
            ID: 34,
            Description: "Senior Automation Developer",
            SecurityLevelID: 2,
        },
    },
    {
        ID: 1615,
        EmployeeID: 675,
        EffectiveDate: "2023-05-01T00:00:00",
        ChangeType: "Intercompany transfer",
        JobTitleID: 38,
        BusinessUnitID: 9,
        CompanyID: 8,
        CostCentreID: 40,
        DepartmentID: 90,
        SiteID: 11,
        ManagerEmployeeID: 2500,
        CreatedAt: "2026-08-11T09:00:00.000",
        JobTitle: {
            ID: 38,
            Description: "Automation Engineer",
            SecurityLevelID: 2,
        },
    },
    {
        ID: 1616,
        EmployeeID: 675,
        EffectiveDate: "2023-10-02T00:00:00",
        ChangeType: "Stepdown",
        JobTitleID: 34,
        BusinessUnitID: 9,
        CompanyID: 8,
        CostCentreID: 40,
        DepartmentID: 90,
        SiteID: 11,
        ManagerEmployeeID: 2500,
        CreatedAt: "2026-08-11T09:00:00.000",
        JobTitle: {
            ID: 34,
            Description: "Senior Automation Developer",
            SecurityLevelID: 2,
        },
    },
    {
        ID: 1617,
        EmployeeID: 675,
        EffectiveDate: "2024-01-08T00:00:00",
        ChangeType: "Contractor moved to permanent",
        JobTitleID: 38,
        BusinessUnitID: 9,
        CompanyID: 8,
        CostCentreID: 40,
        DepartmentID: 90,
        SiteID: 11,
        ManagerEmployeeID: 2500,
        CreatedAt: "2026-08-11T09:00:00.000",
        JobTitle: {
            ID: 38,
            Description: "Automation Engineer",
            SecurityLevelID: 2,
        },
    },
    {
        ID: 1618,
        EmployeeID: 675,
        EffectiveDate: "2024-06-17T00:00:00",
        ChangeType: "New Position",
        JobTitleID: 42,
        BusinessUnitID: 9,
        CompanyID: 8,
        CostCentreID: 40,
        DepartmentID: 90,
        SiteID: 11,
        ManagerEmployeeID: 2500,
        CreatedAt: "2026-08-11T09:00:00.000",
        JobTitle: {
            ID: 42,
            Description: "Lead Automation Engineer",
            SecurityLevelID: 3,
        },
    },
    {
        ID: 1619,
        EmployeeID: 675,
        EffectiveDate: "2025-02-03T00:00:00",
        ChangeType: "Fix Initial System Setup",
        JobTitleID: 42,
        BusinessUnitID: 9,
        CompanyID: 8,
        CostCentreID: 41,
        DepartmentID: 91,
        SiteID: 11,
        ManagerEmployeeID: 2550,
        CreatedAt: "2026-08-11T09:00:00.000",
        JobTitle: {
            ID: 42,
            Description: "Lead Automation Engineer",
            SecurityLevelID: 3,
        },
    },
    {
        ID: 1620,
        EmployeeID: 675,
        EffectiveDate: "2025-08-11T00:00:00",
        ChangeType: "Rehired",
        JobTitleID: 42,
        BusinessUnitID: 9,
        CompanyID: 8,
        CostCentreID: 41,
        DepartmentID: 91,
        SiteID: 11,
        ManagerEmployeeID: 2550,
        CreatedAt: "2026-08-11T09:00:00.000",
        JobTitle: {
            ID: 42,
            Description: "Lead Automation Engineer",
            SecurityLevelID: 3,
        },
    },
    {
        ID: 1621,
        EmployeeID: 675,
        EffectiveDate: "2026-03-02T00:00:00",
        ChangeType: "Other",
        JobTitleID: 42,
        BusinessUnitID: 9,
        CompanyID: 8,
        CostCentreID: 41,
        DepartmentID: 91,
        SiteID: 11,
        ManagerEmployeeID: 2550,
        CreatedAt: "2026-08-11T09:00:00.000",
        JobTitle: {
            ID: 42,
            Description: "Lead Automation Engineer",
            SecurityLevelID: 3,
        },
    },
];

type Style = {
    name: string;
    namePast: string;
    icon: TablerIcon | null;
    extendsPrevious: boolean;
    extendsNext: boolean;
};

type DummyDataWithStyle = (typeof DummyData)[0] & {
    _style: Style;
};

/**
 * The two visible readings are stacked and cross-faded, so the row needs one
 * unambiguous date of its own for assistive technology to announce.
 */
const announcedDate = (value: string, zone: string, locale: string) => {
    const parsed = parseTemporal(value);

    return parsed
        ? formatTimestamp(parsed.epochMs, {
              target: { zone },
              preset: "dateShort",
              locale,
          })
        : undefined;
};

export const AppointmentHistory = () => {
    const { canonicalZone, locale } = useTimeZone();
    const [data, setData] = useState<DummyDataWithStyle[]>([]);
    const [loading, setLoading] = useState(true);

    // An effective date is the day a change took effect, not a moment, so it is
    // announced as recorded rather than converted into the reader's zone.
    const displayZone = canonicalZone;

    const getStyle = (item: (typeof DummyData)[0]) => {
        return isLike(item.ChangeType, "promotion")
            ? {
                  name: "Promotion",
                  namePast: "Promoted",
                  icon: IconTagsChevronUp,
                  extendsPrevious: false,
                  extendsNext: false,
              }
            : isLike(item.ChangeType, "secondment extension")
              ? {
                    name: "Secondment Extension",
                    namePast: "Secondment Extended",
                    icon: null,
                    extendsPrevious: true,
                    extendsNext: true,
                }
              : isLike(item.ChangeType, "training complet")
                ? {
                      name: "Training Completion",
                      namePast: "Training Completed",
                      icon: null,
                      extendsPrevious: true,
                  }
                : isLike(item.ChangeType, "intercompany")
                  ? {
                        name: "Transfer",
                        namePast: "Transferred Intercompany",
                        icon: IconArrowRampRight2,
                        extendsPrevious: false,
                        extendsNext: false,
                    }
                  : isLike(item.ChangeType, "transfer")
                    ? {
                          name: "Transfer",
                          namePast: "Transferred",
                          icon: IconTransfer,
                          extendsPrevious: true,
                          extendsNext: false,
                      }
                    : isLike(item.ChangeType, "stepdown")
                      ? {
                            name: "Stepdown",
                            namePast: "Stepped Down",
                            icon: IconArrowNarrowDown,
                            extendsPrevious: false,
                            extendsNext: false,
                        }
                      : isLike(item.ChangeType, "rehire")
                        ? {
                              name: "Rehired",
                              namePast: "Rehired",
                              icon: IconArrowCapsule,
                              extendsPrevious: true,
                              extendsNext: false,
                          }
                        : isLike(item.ChangeType, "initial system")
                          ? {
                                name: "Initial System Set-up",
                                namePast: "Initial System Set-up",
                                icon: IconSparkles2,
                                extendsPrevious: false,
                                extendsNext: false,
                            }
                          : isLike(item.ChangeType, "new employee")
                            ? {
                                  name: "New Hire",
                                  namePast: "Hired",
                                  icon: IconSparkles2,
                                  extendsPrevious: false,
                                  extendsNext: false,
                              }
                            : isLike(item.ChangeType, "team change")
                              ? {
                                    name: "Team Change",
                                    namePast: "Team Changed",
                                    icon: IconArrowMergeLeft,
                                    extendsPrevious: true,
                                    extendsNext: false,
                                }
                              : isLike(item.ChangeType, "manager change")
                                ? {
                                      name: "Manager Change",
                                      namePast: "Manager Changed",
                                      icon: IconArrowMergeLeft,
                                      extendsPrevious: true,
                                      extendsNext: false,
                                  }
                                : isLike(item.ChangeType, "end of secondment")
                                  ? {
                                        name: "End of Secondment",
                                        namePast: "Secondment Ended",
                                        icon: IconArrowNarrowDownDashed,
                                        extendsPrevious: true,
                                        extendsNext: false,
                                    }
                                  : isLike(
                                          item.ChangeType,
                                          "cost centre change",
                                      )
                                    ? {
                                          name: "Cost Centre Change",
                                          namePast: "Cost Centre Changed",
                                          icon: IconTransfer,
                                          extendsPrevious: false,
                                          extendsNext: false,
                                      }
                                    : isLike(item.ChangeType, "new position")
                                      ? {
                                            name: "New Position",
                                            namePast: "New Position Created",
                                            icon: IconScript,
                                            extendsPrevious: false,
                                            extendsNext: false,
                                        }
                                      : {
                                            name: item.ChangeType,
                                            namePast: item.ChangeType,
                                            icon: IconBrandSketch,
                                            extendsPrevious: false,
                                            extendsNext: false,
                                        };
    };

    // Dummy delay to simulate fetching data
    useEffect(() => {
        setTimeout(() => {
            setData(
                DummyData
                    // Order the data by EffectiveDate ascending (newest first)
                    .sort(
                        (a, b) =>
                            new Date(b.EffectiveDate).getTime() -
                            new Date(a.EffectiveDate).getTime(),
                    )
                    // Add style data to each of the items
                    .map((item) => ({
                        ...item,
                        _style: getStyle(item),
                    })) as DummyDataWithStyle[],
            );
            setLoading(false);
        }, 1000);
    }, []);

    if (loading) {
        return (
            <div className="flex h-56 w-full items-center justify-center">
                <Spinner className="size-5" />
            </div>
        );
    }

    if (!loading && data.length === 0) {
        return (
            <div className="flex h-56 w-full items-center justify-center">
                <IconZoomQuestion stroke={2} className="size-5 text-gray-500" />
                <p className="font-medium text-gray-700 text-sm">
                    No appointments found
                </p>
            </div>
        );
    }

    return (
        <div className="mx-auto w-full">
            <ScrollArea className="h-72" scrollFade={true}>
                <Timeline defaultValue={0} className="px-5 py-5">
                    {data.map((item) => {
                        const style = item._style;

                        // Check if this item is extended by the next item
                        const isExtendedByNext =
                            item.ID < data.length &&
                            data[item.ID]?._style?.extendsNext;
                        const isExtendedByPrevious =
                            item.ID > 1 &&
                            data[item.ID - 1]?._style?.extendsPrevious;

                        return (
                            <TimelineItem
                                className="group/timeline-item group-data-[orientation=vertical]/timeline:not-last:pb-8 sm:group-data-[orientation=vertical]/timeline:ms-10"
                                key={item.ID}
                                step={item.ID}
                            >
                                <TimelineHeader>
                                    <TimelineSeparator
                                        className={cn(
                                            "group-data-[orientation=vertical]/timeline:-left-7 group-data-[orientation=vertical]/timeline:h-[calc(100%-1.5rem-0.25rem)] group-data-[orientation=vertical]/timeline:translate-y-6.5",
                                            (style.extendsPrevious ||
                                                isExtendedByNext ||
                                                isExtendedByPrevious) &&
                                                "bg-transparent [background-image:repeating-linear-gradient(45deg,color-mix(in_oklab,_var(--primary)_10%,_transparent)_0px,color-mix(in_oklab,_var(--primary)_10%,_transparent)_10px,transparent_10px,transparent_20px)]",
                                        )}
                                    />

                                    <TimelineTitle className="font-bold text-[14px] leading-5 2xl:flex 2xl:flex-row 2xl:items-center 2xl:gap-6">
                                        <span>{style.namePast}</span>
                                    </TimelineTitle>

                                    <TimelineIndicator
                                        className={cn(
                                            "flex size-6 items-center justify-center group-data-[orientation=vertical]/timeline:-left-7 group-data-completed/timeline-item:bg-primary group-data-completed/timeline-item:text-primary-foreground",
                                            style.extendsPrevious ||
                                                isExtendedByNext ||
                                                isExtendedByPrevious
                                                ? "border-3 border-primary/10 bg-transparent text-blue-900/30"
                                                : "border-none bg-primary/10 text-blue-900/60",
                                        )}
                                    >
                                        {style.icon && (
                                            <style.icon
                                                className="size-4"
                                                stroke={2}
                                            />
                                        )}
                                    </TimelineIndicator>
                                </TimelineHeader>

                                <TimelineContent>
                                    <p className="flex w-full select-text flex-row items-center justify-start gap-2 font-semibold text-gray-700/80 text-sm">
                                        {item.JobTitle.Description}
                                    </p>

                                    <TimelineDate
                                        className="relative mt-2 h-4 text-gray-400"
                                        dateTime={item.EffectiveDate}
                                        aria-label={announcedDate(
                                            item.EffectiveDate,
                                            displayZone,
                                            locale,
                                        )}
                                    >
                                        <span
                                            data-slot="relative-date"
                                            className="absolute top-0 left-0 transition-all delay-300 duration-400 hover:transition-all group-hover/timeline-item:opacity-0"
                                        >
                                            <RelativeTimestamp
                                                value={item.EffectiveDate}
                                                precision="coarse"
                                                tooltip={false}
                                            />
                                        </span>
                                        <span
                                            data-slot="full-date"
                                            className="absolute top-0 left-0 opacity-0 transition-all delay-300 duration-400 hover:transition-all group-hover/timeline-item:opacity-100"
                                        >
                                            <Timestamp
                                                value={item.EffectiveDate}
                                                preset="date"
                                                plain
                                                tooltip={false}
                                            />
                                        </span>
                                    </TimelineDate>
                                </TimelineContent>
                            </TimelineItem>
                        );
                    })}
                </Timeline>
            </ScrollArea>
        </div>
    );
};
