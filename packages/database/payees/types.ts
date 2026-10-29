export interface Payee {
    id: string;
    name: string;
    archivedAt: string | null;
    budgetItemCount: number;
}

export interface PayeeList {
    payees: Payee[];
    pagination: {
        page: number;
        limit: number;
        total: number;
        hasMore: boolean;
    };
}
