"use client";

import {
    IconAdjustmentsHorizontal,
    IconAlertTriangle,
    IconAlignBoxBottomCenter,
    IconAlignBoxCenterMiddle,
    IconAlignBoxTopCenter,
    IconAlignCenter,
    IconAlignLeft,
    IconAlignRight,
    IconArrowBackUp,
    IconArrowDown,
    IconArrowForwardUp,
    IconArrowMerge,
    IconArrowsHorizontal,
    IconArrowsMove,
    IconArrowsVertical,
    IconArrowUp,
    IconArrowUpRight,
    IconBold,
    IconBook,
    IconBrush,
    IconCamera,
    IconCheck,
    IconChevronDown,
    IconChevronLeft,
    IconChevronRight,
    IconChevronUp,
    IconCircle,
    IconCircleDot,
    IconCircleMinus,
    IconCirclePlus,
    IconClipboard,
    IconCopy,
    IconCursorText,
    IconDeviceFloppy,
    IconDots,
    IconDownload,
    IconEdit,
    IconExternalLink,
    IconEye,
    IconEyeOff,
    IconFile,
    IconFilePlus,
    IconFileText,
    IconFlag,
    IconForms,
    IconHandStop,
    IconHighlight,
    IconInfoCircle,
    IconItalic,
    IconKey,
    IconKeyboard,
    IconLayersSubtract,
    IconLayersUnion,
    IconLayoutGrid,
    IconLayoutSidebar,
    IconLayoutSidebarRight,
    IconLine,
    IconLink,
    IconList,
    IconListTree,
    IconLock,
    IconLockOpen,
    IconMaximize,
    IconMessage2,
    IconMessageCircle,
    IconMessages,
    IconMinimize,
    IconMinus,
    IconNote,
    IconPalette,
    IconPaperclip,
    IconPencil,
    IconPhoto,
    IconPlus,
    IconPointer,
    IconPolygon,
    IconPrinter,
    IconRefresh,
    IconReplace,
    IconRotateClockwise,
    IconRubberStamp,
    IconScissors,
    IconSearch,
    IconSelect,
    IconShieldLock,
    IconSignature,
    IconSparkles,
    IconSquare,
    IconSquareCheck,
    IconSquareDashed,
    IconStack2,
    IconStrikethrough,
    IconTrash,
    IconTypography,
    IconUnderline,
    IconUpload,
    IconVectorSpline,
    IconWaveSine,
    IconX,
    IconZoomInArea,
} from "@tabler/icons-react";
import type * as React from "react";

export interface PdfEditorGlyphProps {
    className?: string;
    style?: React.CSSProperties;
}

export type PdfEditorGlyph = React.ComponentType<PdfEditorGlyphProps>;

export function PanelLeftGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconLayoutSidebar className={className} style={style} />;
}

export function PanelRightGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconLayoutSidebarRight className={className} style={style} />;
}

export function UndoGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconArrowBackUp className={className} style={style} />;
}

export function RedoGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconArrowForwardUp className={className} style={style} />;
}

export function ZoomOutGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconCircleMinus className={className} style={style} />;
}

export function ZoomInGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconCirclePlus className={className} style={style} />;
}

export function RotateGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconRotateClockwise className={className} style={style} />;
}

export function SearchGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconSearch className={className} style={style} />;
}

export function MoreGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconDots className={className} style={style} />;
}

export function DownloadGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconDownload className={className} style={style} />;
}

export function UploadGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconUpload className={className} style={style} />;
}

export function PrintGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconPrinter className={className} style={style} />;
}

export function FullscreenGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconMaximize className={className} style={style} />;
}

export function ExitFullscreenGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconMinimize className={className} style={style} />;
}

export function HandGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconHandStop className={className} style={style} />;
}

export function CursorGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconPointer className={className} style={style} />;
}

export function CameraGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconCamera className={className} style={style} />;
}

export function MarqueeZoomGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconZoomInArea className={className} style={style} />;
}

export function BookOpenGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconBook className={className} style={style} />;
}

export function FileGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconFile className={className} style={style} />;
}

export function ArrowsHorizontalGlyph({
    className,
    style,
}: PdfEditorGlyphProps) {
    return <IconArrowsHorizontal className={className} style={style} />;
}

export function ArrowsVerticalGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconArrowsVertical className={className} style={style} />;
}

export function HighlighterGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconHighlight className={className} style={style} />;
}

export function UnderlineGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconUnderline className={className} style={style} />;
}

export function StrikethroughGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconStrikethrough className={className} style={style} />;
}

export function SquigglyGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconWaveSine className={className} style={style} />;
}

export function PenGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconPencil className={className} style={style} />;
}

export function BrushGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconBrush className={className} style={style} />;
}

export function TextGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconTypography className={className} style={style} />;
}

export function TextFontGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconTypography className={className} style={style} />;
}

export function CalloutGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconMessage2 className={className} style={style} />;
}

export function StickyNoteGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconNote className={className} style={style} />;
}

export function SquareGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconSquare className={className} style={style} />;
}

export function CircleGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconCircle className={className} style={style} />;
}

export function LineGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconLine className={className} style={style} />;
}

export function ArrowGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconArrowUpRight className={className} style={style} />;
}

export function PolylineGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconVectorSpline className={className} style={style} />;
}

export function PolygonGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconPolygon className={className} style={style} />;
}

export function ImageGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconPhoto className={className} style={style} />;
}

export function StampGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconRubberStamp className={className} style={style} />;
}

export function LinkGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconLink className={className} style={style} />;
}

export function InsertTextGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconCursorText className={className} style={style} />;
}

export function ReplaceTextGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconReplace className={className} style={style} />;
}

export function TrashGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconTrash className={className} style={style} />;
}

export function GroupGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconLayersUnion className={className} style={style} />;
}

export function UngroupGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconLayersSubtract className={className} style={style} />;
}

export function LockGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconLock className={className} style={style} />;
}

export function UnlockGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconLockOpen className={className} style={style} />;
}

export function CommentGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconMessageCircle className={className} style={style} />;
}

export function CommentsGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconMessages className={className} style={style} />;
}

export function CheckGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconCheck className={className} style={style} />;
}

export function CloseGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconX className={className} style={style} />;
}

export function PlusGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconPlus className={className} style={style} />;
}

export function MinusGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconMinus className={className} style={style} />;
}

export function CopyGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconCopy className={className} style={style} />;
}

export function EyeOffGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconEyeOff className={className} style={style} />;
}

export function EyeGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconEye className={className} style={style} />;
}

export function RedactAreaGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconSquareDashed className={className} style={style} />;
}

export function SignatureGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconSignature className={className} style={style} />;
}

export function TextFieldGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconForms className={className} style={style} />;
}

export function CheckboxGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconSquareCheck className={className} style={style} />;
}

export function RadioGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconCircleDot className={className} style={style} />;
}

export function ComboboxGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconSelect className={className} style={style} />;
}

export function ListboxGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconList className={className} style={style} />;
}

export function ListTreeGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconListTree className={className} style={style} />;
}

export function PaperclipGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconPaperclip className={className} style={style} />;
}

export function GridGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconLayoutGrid className={className} style={style} />;
}

export function SlidersGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconAdjustmentsHorizontal className={className} style={style} />;
}

export function InfoGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconInfoCircle className={className} style={style} />;
}

export function ShieldGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconShieldLock className={className} style={style} />;
}

export function FileTextGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconFileText className={className} style={style} />;
}

export function ChevronDownGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconChevronDown className={className} style={style} />;
}

export function ChevronUpGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconChevronUp className={className} style={style} />;
}

export function ChevronLeftGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconChevronLeft className={className} style={style} />;
}

export function ChevronRightGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconChevronRight className={className} style={style} />;
}

export function LayersGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconStack2 className={className} style={style} />;
}

export function FilePlusGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconFilePlus className={className} style={style} />;
}

export function ScissorsGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconScissors className={className} style={style} />;
}

export function MergeGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconArrowMerge className={className} style={style} />;
}

export function RefreshGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconRefresh className={className} style={style} />;
}

export function SaveGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconDeviceFloppy className={className} style={style} />;
}

export function KeyboardGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconKeyboard className={className} style={style} />;
}

export function PaletteGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconPalette className={className} style={style} />;
}

export function BoldGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconBold className={className} style={style} />;
}

export function ItalicGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconItalic className={className} style={style} />;
}

export function AlignLeftGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconAlignLeft className={className} style={style} />;
}

export function AlignCenterGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconAlignCenter className={className} style={style} />;
}

export function AlignRightGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconAlignRight className={className} style={style} />;
}

export function AlignTopGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconAlignBoxTopCenter className={className} style={style} />;
}

export function AlignMiddleGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconAlignBoxCenterMiddle className={className} style={style} />;
}

export function AlignBottomGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconAlignBoxBottomCenter className={className} style={style} />;
}

export function FlagGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconFlag className={className} style={style} />;
}

export function ClipboardGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconClipboard className={className} style={style} />;
}

export function KeyGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconKey className={className} style={style} />;
}

export function ExternalLinkGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconExternalLink className={className} style={style} />;
}

export function MoveGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconArrowsMove className={className} style={style} />;
}

export function AlertGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconAlertTriangle className={className} style={style} />;
}

export function ArrowUpGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconArrowUp className={className} style={style} />;
}

export function ArrowDownGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconArrowDown className={className} style={style} />;
}

export function EditGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconEdit className={className} style={style} />;
}

export function SparklesGlyph({ className, style }: PdfEditorGlyphProps) {
    return <IconSparkles className={className} style={style} />;
}
