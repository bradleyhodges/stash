/** Keep provider pending markers out of the display title while preserving the raw record elsewhere. */
export const transactionDescription = (description: string): string => {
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
};
