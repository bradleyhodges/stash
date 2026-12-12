export interface MerchantDetails {
    brand: string;
    domain: string | null;
    entity: string | null;
    description: string | null;
    help: string | null;
    abn: string | null;
    phone: string | null;
    brandName?: string;
    coordinates?: { latitude: number; longitude: number; label: string | null };
    source?: "local_correction" | "catalogue";
}
