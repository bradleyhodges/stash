import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import duration from "dayjs/plugin/duration";
import isBetween from "dayjs/plugin/isBetween";
import isToday from "dayjs/plugin/isToday";
import localizedFormat from "dayjs/plugin/localizedFormat";
import minmax from "dayjs/plugin/minMax";
import quarterOfYear from "dayjs/plugin/quarterOfYear";
import relativeTime from "dayjs/plugin/relativeTime";
import timeZone from "dayjs/plugin/timezone";
import toArray from "dayjs/plugin/toArray";
import utc from "dayjs/plugin/utc";
import greetPlugin from "dayjs-greet";
import dayjsParser from "dayjs-parser";
import dayjsRecur from "dayjs-recur";
import businessDaysPlugin from "./plugins/business-days-plugin";

export type Dayjs = dayjs.Dayjs;

export type { ConfigType } from "dayjs";

// Configure the shared factory once, with UTC available before the timezone plugin
dayjs.extend(customParseFormat);
dayjs.extend(businessDaysPlugin);
dayjs.extend(isBetween);
dayjs.extend(isToday);
dayjs.extend(localizedFormat);
dayjs.extend(relativeTime);
dayjs.extend(utc);
dayjs.extend(timeZone);
dayjs.extend(toArray);
dayjs.extend(minmax);
dayjs.extend(duration);
dayjs.extend(dayjsParser);
dayjs.extend(dayjsRecur);
dayjs.extend(greetPlugin);
dayjs.extend(quarterOfYear);

export default dayjs;
