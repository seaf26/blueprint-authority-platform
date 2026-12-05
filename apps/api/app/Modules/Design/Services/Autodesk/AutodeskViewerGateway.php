<?php

namespace App\Modules\Design\Services\Autodesk;

/**
 * Narrow boundary to Autodesk Platform Services (spec 300). Implementations must keep the client secret
 * inside the server and must never log tokens or credentials.
 */
interface AutodeskViewerGateway
{
    /** True only when the provider is explicitly enabled and every credential is present. */
    public function isConfigured(): bool;

    /**
     * Copies the verified private bytes to Autodesk and returns the viewer document URN.
     *
     * @param  resource  $stream
     *
     * @throws AutodeskViewerException
     */
    public function uploadObject(string $objectKey, mixed $stream): string;

    /** Data region the viewer must stream from; it has to match where the file was stored. */
    public function viewerRegion(): string;

    /** @throws AutodeskViewerException */
    public function startTranslation(string $urn): void;

    /**
     * @return 'pending'|'ready'|'failed'
     *
     * @throws AutodeskViewerException
     */
    public function translationState(string $urn): string;

    /**
     * Short-lived read-only token for the browser viewer. Never persisted.
     *
     * @return array{access_token: string, expires_in: int}
     *
     * @throws AutodeskViewerException
     */
    public function viewerToken(): array;
}
