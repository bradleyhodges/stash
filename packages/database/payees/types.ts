export type Payee = {
    id: string;
    name: string;
    archivedAt: string | null;
    budgetItemCount: number;
};

export type PayeeList = {
    payees: Payee[];
    pagination: {
        page: number;
        limit: number;
        total: number;
        hasMore: boolean;
    };
};
