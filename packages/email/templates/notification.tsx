import {
    Body,
    Button,
    Column,
    Container,
    Head,
    Heading,
    Hr,
    Html,
    Link,
    Preview,
    Row,
    Section,
    Text,
} from "@react-email/components";
import type { ReactElement } from "react";

const TEXT_COLOUR = "#152238";

const MUTED_TEXT_COLOUR = "#637083";

const BRAND_COLOUR = "#114df7";

const BORDER_COLOUR = "#e6eaf0";

const SMALL_TEXT_STYLE = {
    fontSize: "14px",
    lineHeight: "21px",
    color: MUTED_TEXT_COLOUR,
};

interface DigestEmail {
    month: string;
    wealth: string;
    wealthCaption: string;
    change: string;
    wealthSummary?: { name: string; amount: string; change: string | null }[];
    spend: string;
    spendCaption: string;
    categories: { name: string; amount: string; share: number }[];
    merchants: { name: string; amount: string }[];
    purchases: { name: string; amount: string; date: string }[];
    coverage: string;
}

export interface NotificationEmailProps {
    application: string;
    title: string;
    body: string;
    url: string;
    preferencesUrl: string;
    digest?: DigestEmail;
}

/** Table-based layout and inline styles keep the digest readable in Outlook and mobile clients. */
export const NotificationEmail = ({
    application,
    title,
    body,
    url,
    preferencesUrl,
    digest,
}: NotificationEmailProps): ReactElement => {
    return (
        <Html lang="en">
            <Head />

            <Preview>
                {digest
                    ? `${digest.month}: ${digest.spend} spent. ${digest.change}`
                    : body}
            </Preview>

            <Body
                style={{
                    backgroundColor: "#f3f5f9",
                    fontFamily: "Arial, Helvetica, sans-serif",
                    color: TEXT_COLOUR,
                    margin: 0,
                    padding: "28px 12px",
                }}
            >
                <Container
                    style={{
                        maxWidth: "600px",
                        backgroundColor: "#ffffff",
                        borderRadius: "16px",
                        border: `1px solid ${BORDER_COLOUR}`,
                        overflow: "hidden",
                    }}
                >
                    <Section
                        style={{
                            padding: "28px 28px 20px",
                            borderTop: `4px solid ${BRAND_COLOUR}`,
                        }}
                    >
                        <Text
                            style={{
                                margin: "0 0 24px",
                                fontSize: "18px",
                                fontWeight: 700,
                                color: BRAND_COLOUR,
                            }}
                        >
                            {application}
                        </Text>

                        {digest && (
                            <Text
                                style={{
                                    ...SMALL_TEXT_STYLE,
                                    margin: "0 0 8px",
                                }}
                            >
                                {digest.month} · Your monthly review
                            </Text>
                        )}

                        <Heading
                            as="h1"
                            style={{
                                fontSize: "28px",
                                lineHeight: "34px",
                                letterSpacing: "-0.7px",
                                margin: "0 0 12px",
                            }}
                        >
                            {title}
                        </Heading>

                        <Text
                            style={{
                                ...SMALL_TEXT_STYLE,
                                fontSize: "15px",
                                lineHeight: "24px",
                                margin: 0,
                            }}
                        >
                            {body}
                        </Text>
                    </Section>

                    {digest && <DigestSections digest={digest} />}

                    <Section style={{ padding: "24px 28px 28px" }}>
                        <Button
                            href={url}
                            style={{
                                backgroundColor: BRAND_COLOUR,
                                color: "#ffffff",
                                fontSize: "14px",
                                fontWeight: 600,
                                padding: "13px 20px",
                                borderRadius: "8px",
                                textDecoration: "none",
                            }}
                        >
                            {digest ? "Explore your month" : "Open Stash"}
                        </Button>

                        {digest && (
                            <Text
                                style={{
                                    ...SMALL_TEXT_STYLE,
                                    margin: "20px 0 0",
                                }}
                            >
                                {digest.coverage}
                            </Text>
                        )}
                    </Section>

                    <Section
                        style={{
                            backgroundColor: "#fafbfc",
                            borderTop: `1px solid ${BORDER_COLOUR}`,
                            padding: "18px 28px",
                        }}
                    >
                        <Text style={{ ...SMALL_TEXT_STYLE, margin: 0 }}>
                            Sent because you enabled notifications in{" "}
                            {application}.<br />
                            <Link
                                href={preferencesUrl}
                                style={{ color: BRAND_COLOUR }}
                            >
                                Manage notifications or unsubscribe
                            </Link>
                        </Text>
                    </Section>
                </Container>
            </Body>
        </Html>
    );
};

/**
 * Shows the monthly totals and lists when their source data is available.
 *
 * @param props - The formatted monthly digest.
 *
 * @returns The report sections between the email introduction and call to action.
 */
const DigestSections = ({ digest }: { digest: DigestEmail }): ReactElement => {
    return (
        <Section style={{ padding: "0 28px" }}>
            <Section
                style={{
                    backgroundColor: "#f5f8ff",
                    borderRadius: "10px",
                    padding: "20px",
                    border: "1px solid #dfe7ff",
                }}
            >
                <Text style={{ ...SMALL_TEXT_STYLE, margin: "0 0 8px" }}>
                    Wealth · AUD
                </Text>

                {digest.wealthSummary ? (
                    <WealthSummary items={digest.wealthSummary} />
                ) : (
                    <Heading
                        as="h2"
                        style={{
                            fontSize: "32px",
                            lineHeight: "38px",
                            margin: "0 0 8px",
                            letterSpacing: "-1px",
                        }}
                    >
                        {digest.wealth}
                    </Heading>
                )}

                {!digest.wealthSummary?.[0]?.change && (
                    <Text
                        style={{
                            fontSize: "14px",
                            fontWeight: 600,
                            margin: "0 0 8px",
                        }}
                    >
                        {digest.change}
                    </Text>
                )}

                <Text style={{ ...SMALL_TEXT_STYLE, margin: 0 }}>
                    {digest.wealthCaption}
                </Text>
            </Section>

            <Section style={{ padding: "24px 0" }}>
                <Text style={{ ...SMALL_TEXT_STYLE, margin: "0 0 6px" }}>
                    Spending · AUD
                </Text>

                <Heading
                    as="h2"
                    style={{
                        fontSize: "26px",
                        margin: "0 0 6px",
                    }}
                >
                    {digest.spend}
                </Heading>

                <Text style={{ ...SMALL_TEXT_STYLE, margin: 0 }}>
                    {digest.spendCaption}
                </Text>
            </Section>

            {!!digest.categories.length && (
                <Section>
                    <Heading
                        as="h2"
                        style={{
                            fontSize: "16px",
                            margin: "0 0 16px",
                        }}
                    >
                        Where your money went
                    </Heading>

                    {digest.categories.map((item) => (
                        <Section
                            key={item.name}
                            style={{ marginBottom: "14px" }}
                        >
                            <Row>
                                <Column
                                    style={{
                                        fontSize: "14px",
                                        paddingBottom: "7px",
                                    }}
                                >
                                    {item.name}
                                </Column>

                                <Column
                                    align="right"
                                    style={{
                                        fontSize: "14px",
                                        fontWeight: 600,
                                        paddingBottom: "7px",
                                    }}
                                >
                                    {item.amount}
                                </Column>
                            </Row>

                            <table
                                role="presentation"
                                width="100%"
                                cellSpacing="0"
                                cellPadding="0"
                            >
                                <tbody>
                                    <tr>
                                        <td
                                            style={{
                                                height: "6px",
                                                backgroundColor: "#edf1f7",
                                                borderRadius: "4px",
                                            }}
                                        >
                                            <div
                                                style={{
                                                    width: `${Math.max(1, Math.min(100, item.share))}%`,
                                                    height: "6px",
                                                    backgroundColor:
                                                        BRAND_COLOUR,
                                                    borderRadius: "4px",
                                                }}
                                            />
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </Section>
                    ))}
                </Section>
            )}

            {!!digest.merchants.length && (
                <Section>
                    <Hr
                        style={{
                            borderColor: BORDER_COLOUR,
                            margin: "24px 0",
                        }}
                    />

                    <Heading
                        as="h2"
                        style={{
                            fontSize: "16px",
                            margin: "0 0 14px",
                        }}
                    >
                        Your top merchants
                    </Heading>

                    {digest.merchants.map((item, i) => (
                        <Row key={item.name}>
                            <Column
                                style={{
                                    ...SMALL_TEXT_STYLE,
                                    width: "24px",
                                    padding: "7px 0",
                                }}
                            >
                                {i + 1}
                            </Column>

                            <Column
                                style={{
                                    fontSize: "14px",
                                    padding: "7px 0",
                                }}
                            >
                                {item.name}
                            </Column>

                            <Column
                                align="right"
                                style={{
                                    fontSize: "14px",
                                    fontWeight: 600,
                                    padding: "7px 0",
                                }}
                            >
                                {item.amount}
                            </Column>
                        </Row>
                    ))}
                </Section>
            )}

            {!!digest.purchases.length && (
                <Section>
                    <Hr
                        style={{
                            borderColor: BORDER_COLOUR,
                            margin: "24px 0",
                        }}
                    />

                    <Heading
                        as="h2"
                        style={{
                            fontSize: "16px",
                            margin: "0 0 14px",
                        }}
                    >
                        The bigger purchases
                    </Heading>

                    {digest.purchases.map((item, i) => (
                        // The email renderer emits one HTML snapshot, so identical purchases never reconcile across renders.
                        // react-doctor-disable-next-line no-array-index-as-key
                        <Row
                            key={
                                // biome-ignore lint/suspicious/noArrayIndexKey: The email is rendered once to HTML.
                                `${item.name}-${i}`
                            }
                        >
                            <Column
                                style={{
                                    fontSize: "14px",
                                    padding: "8px 0",
                                }}
                            >
                                {item.name}

                                <br />

                                <span style={SMALL_TEXT_STYLE}>
                                    {item.date}
                                </span>
                            </Column>

                            <Column
                                align="right"
                                style={{
                                    fontSize: "14px",
                                    fontWeight: 600,
                                    padding: "8px 0",
                                }}
                            >
                                {item.amount}
                            </Column>
                        </Row>
                    ))}
                </Section>
            )}
        </Section>
    );
};

const WealthSummary = ({
    items,
}: {
    items: NonNullable<DigestEmail["wealthSummary"]>;
}): ReactElement => {
    return (
        <Section style={{ marginBottom: "12px" }}>
            {items.map((item, index) => (
                <Row key={item.name}>
                    <Column
                        style={{
                            fontSize: "14px",
                            fontWeight: index === 0 ? 700 : 400,
                            padding: "10px 12px 10px 0",
                            verticalAlign: "top",
                        }}
                    >
                        {item.name}
                    </Column>

                    <Column
                        align="right"
                        style={{ padding: "8px 0", verticalAlign: "top" }}
                    >
                        <Text
                            style={{
                                fontSize: index === 0 ? "26px" : "16px",
                                lineHeight: index === 0 ? "32px" : "24px",
                                fontWeight: 700,
                                margin: 0,
                            }}
                        >
                            {item.amount}
                        </Text>

                        {item.change && (
                            <Text
                                style={{
                                    ...SMALL_TEXT_STYLE,
                                    fontSize: "12px",
                                    margin: 0,
                                }}
                            >
                                {item.change}
                            </Text>
                        )}
                    </Column>
                </Row>
            ))}
        </Section>
    );
};
