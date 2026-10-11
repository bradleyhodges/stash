/** Keep provider pending markers out of the display title while preserving the raw record elsewhere. */
export function transactionDescription(description: string) {
    return description
        .replace(/^- pending - /gi, "")
        .replace(/^- pending /gi, "")
        .replace(/^pending - /gi, "")
        .replace(/^-pending- /gi, "")
        .replace(/^-pending /gi, "")
        .replace(/^pending- /gi, "")
        .replace(/^(pending) /gi, "")
        .replace(/^pending /gi, "")
        .replace(/^- /gi, "")
        .replace(/ -$/gi, "")
        .replace(/ +/gi, " ")
        .trim();
}
