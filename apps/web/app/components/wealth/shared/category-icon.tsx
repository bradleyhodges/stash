import { cn } from "@repo/design-system/lib/utils";
import {
    IconAntenna,
    IconArrowsExchange2,
    IconAsterisk,
    IconBabyCarriage,
    IconBallFootball,
    IconBarbell,
    IconBike,
    IconBolt,
    IconBone,
    IconBooks,
    IconBriefcase,
    IconBuildingBank,
    IconBuildingEstate,
    IconBuildingHospital,
    IconBuildingStore,
    IconBulb,
    IconBus,
    IconCake,
    IconCalendar,
    IconCamera,
    IconCampfire,
    IconCar,
    IconCarrot,
    IconCash,
    IconCashHeart,
    IconCashRegister,
    IconCat,
    IconChartLine,
    IconCoffee,
    IconCoin,
    IconCreditCard,
    IconDental,
    IconDeviceGamepad,
    IconDeviceLaptop,
    IconDeviceMobile,
    IconDeviceTv,
    IconDog,
    IconDroplet,
    IconFileInvoice,
    IconFlame,
    IconFolder,
    IconGasStation,
    IconGift,
    IconGlass,
    IconHeadphones,
    IconHeart,
    IconHeartRateMonitor,
    IconHome,
    IconIceCream,
    IconKey,
    IconLuggage,
    IconMeat,
    IconMoneybagPlus,
    IconMoustache,
    IconMovie,
    IconMusic,
    IconPalette,
    IconPaw,
    IconPercentage,
    IconPigMoney,
    IconPill,
    IconPizza,
    IconPlaneDeparture,
    IconPlant,
    IconPrinter,
    IconReceipt,
    IconRepeat,
    IconRoute,
    IconRouter,
    IconSailboat,
    IconSchool,
    IconScissors,
    IconShirt,
    IconShoppingBag,
    IconShoppingCart,
    IconSofa,
    IconStar,
    IconStethoscope,
    IconSun,
    IconTag,
    IconTarget,
    IconTicket,
    IconTie,
    IconTool,
    IconTools,
    IconToolsKitchen2,
    IconTrain,
    IconUmbrella,
    IconUsers,
    IconWallet,
} from "@tabler/icons-react";
import type { ReactElement } from "react";

// Static imports keep the full Tabler registry out of financial views
const SYMBOLS = {
    IconCoin,
    IconTie,
    IconMoneybagPlus,
    IconBriefcase,
    IconCash,
    IconPigMoney,
    IconWallet,
    IconCreditCard,
    IconCashRegister,
    IconBuildingBank,
    IconChartLine,
    IconPercentage,
    IconArrowsExchange2,
    IconReceipt,
    IconFileInvoice,
    IconRepeat,
    IconCashHeart,
    IconUmbrella,
    IconHome,
    IconBuildingEstate,
    IconKey,
    IconAntenna,
    IconBolt,
    IconBulb,
    IconDroplet,
    IconFlame,
    IconRouter,
    IconDeviceMobile,
    IconTools,
    IconTool,
    IconSofa,
    IconPlant,
    IconSun,
    IconBuildingStore,
    IconDeviceLaptop,
    IconPrinter,
    IconCarrot,
    IconPizza,
    IconShoppingCart,
    IconCoffee,
    IconGlass,
    IconMeat,
    IconToolsKitchen2,
    IconCake,
    IconIceCream,
    IconRoute,
    IconCar,
    IconBus,
    IconGasStation,
    IconTrain,
    IconBike,
    IconPlaneDeparture,
    IconSailboat,
    IconLuggage,
    IconShoppingBag,
    IconShirt,
    IconGift,
    IconMoustache,
    IconScissors,
    IconPalette,
    IconMusic,
    IconHeadphones,
    IconDeviceTv,
    IconMovie,
    IconDeviceGamepad,
    IconCamera,
    IconBallFootball,
    IconBarbell,
    IconCampfire,
    IconTicket,
    IconBooks,
    IconSchool,
    IconHeart,
    IconUsers,
    IconBabyCarriage,
    IconPaw,
    IconBone,
    IconDog,
    IconCat,
    IconDental,
    IconStethoscope,
    IconPill,
    IconBuildingHospital,
    IconHeartRateMonitor,
    IconStar,
    IconTag,
    IconCalendar,
    IconTarget,
    IconFolder,
    IconAsterisk,
};

export type CategorySymbol = keyof typeof SYMBOLS;

type CategoryAppearance = {
    colour?: string | null;
    icon?: string | null;
    tablerIcon?: string | null;
};

/** Renders a selected icon or emoji, falling back to the existing category colour dot. */
export const CategoryIcon = ({
    category,
    className,
    stroke = 2.4,
}: {
    category?: CategoryAppearance;
    className?: string;
    stroke?: number;
}): ReactElement | null => {
    if (!category) return null;
    const { colour, icon, tablerIcon } = category;
    const key = tablerIcon ?? icon;

    if (key && Object.hasOwn(SYMBOLS, key)) {
        const IconComponent = SYMBOLS[key as CategorySymbol];

        return (
            <IconComponent
                aria-hidden="true"
                className={cn("size-3.75 shrink-0", className)}
                stroke={stroke}
                style={{ color: colour ?? undefined }}
            />
        );
    }

    if (icon && /^\p{Extended_Pictographic}/u.test(icon))
        return (
            <span
                aria-hidden="true"
                className={cn(
                    "inline-flex size-3.75 shrink-0 items-center justify-center leading-none",
                    className,
                )}
            >
                {icon}
            </span>
        );

    return colour ? (
        <span
            aria-hidden="true"
            className="flex size-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: colour }}
        />
    ) : null;
};
