import type { IncomeReceipt, IncomeState } from "@/lib/income/types";
import { SelectField } from "../../wealth/forms/select-field";

interface ConnectionFieldsProps {
    state: IncomeState;
    receipt?: IncomeReceipt;
    provider: "bank" | "stripe";
    selectedConnection: string | null;
    selectedAccount: string | null;
    onConnectionChange: (value: string | null) => void;
    onAccountChange: (value: string | null) => void;
}
export function ConnectionFields({
    state,
    receipt,
    provider,
    selectedConnection,
    selectedAccount,
    onConnectionChange,
    onAccountChange,
}: ConnectionFieldsProps) {
    return (
        <>
            {" "}
            <SelectField
                key={provider}
                label="Connection"
                name="connectionId"
                value={selectedConnection ?? ""}
                onValueChange={(value) => {
                    onConnectionChange(value || null);
                }}
            >
                <option value="">
                    Any {provider === "stripe" ? "Stripe" : "bank"} connection
                </option>
                {selectedConnection &&
                    !(provider === "stripe"
                        ? state.stripeConnections.some(
                              (row) => row.id === selectedConnection,
                          )
                        : state.accounts.some(
                              (row) => row.connectionId === selectedConnection,
                          )) && (
                        <option value={selectedConnection}>
                            Current connection
                        </option>
                    )}
                {provider === "stripe"
                    ? state.stripeConnections.map((row) => (
                          <option key={row.id} value={row.id}>
                              {row.name}
                              {row.livemode ? "" : " (test)"}
                          </option>
                      ))
                    : [
                          ...new Map(
                              state.accounts.map((row) => [
                                  row.connectionId,
                                  row,
                              ]),
                          ).values(),
                      ].map((row) => (
                          <option
                              key={row.connectionId}
                              value={row.connectionId}
                          >
                              {row.name} connection
                          </option>
                      ))}
            </SelectField>
            {provider === "bank" && (
                <SelectField
                    label="Bank account"
                    name="accountId"
                    value={selectedAccount ?? ""}
                    onValueChange={(value) => onAccountChange(value || null)}
                >
                    <option value="">Any account</option>
                    {selectedAccount &&
                        !state.accounts.some(
                            (row) => row.id === selectedAccount,
                        ) && (
                            <option value={selectedAccount}>
                                {receipt?.accountName || "Current bank account"}
                            </option>
                        )}
                    {state.accounts
                        .filter(
                            (row) =>
                                !selectedConnection ||
                                row.connectionId === selectedConnection,
                        )
                        .map((row) => (
                            <option
                                key={`${row.connectionId}:${row.id}`}
                                value={row.id}
                            >
                                {row.name}
                            </option>
                        ))}
                </SelectField>
            )}
        </>
    );
}
