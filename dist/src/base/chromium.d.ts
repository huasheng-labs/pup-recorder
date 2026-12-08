export interface ChromiumOptions {
    disableGpu: boolean;
    disableWebSecurity: boolean;
    ignoreCertificateErrors: boolean;
    proxy?: string;
}
export declare function chromiumOptions({ disableGpu, disableWebSecurity, ignoreCertificateErrors, proxy, }: ChromiumOptions): Promise<string[]>;
