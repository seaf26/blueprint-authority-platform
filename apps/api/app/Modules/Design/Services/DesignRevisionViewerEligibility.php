<?php

namespace App\Modules\Design\Services;

use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\Design\Services\Autodesk\AutodeskViewerGateway;

/** Decides whether a revision's attached file may be offered to the Autodesk viewer (spec 300). */
final readonly class DesignRevisionViewerEligibility
{
    /** @var list<string> */
    public const EXTENSIONS = ['dwg', 'dxf'];

    public function __construct(
        private AutodeskViewerGateway $gateway,
        private FileVersionRepository $fileVersions,
    ) {}

    public function enabled(): bool
    {
        return $this->gateway->isConfigured();
    }

    public static function supportsFilename(string $filename): bool
    {
        return in_array(strtolower(pathinfo($filename, PATHINFO_EXTENSION)), self::EXTENSIONS, true);
    }

    /** Cheap when the provider is off: no file lookup happens. */
    public function revisionIsViewable(string $projectId, object $revision): bool
    {
        if (! $this->enabled() || ! is_string($revision->file_version_id) || $revision->file_version_id === '') {
            return false;
        }

        $metadata = $this->fileVersions->findOriginalDesignRevisionVersion(
            $revision->file_version_id,
            $projectId,
            (string) $revision->uploader_company_id,
            (string) $revision->id,
            (int) $revision->business_revision,
        );

        return $metadata !== null && self::supportsFilename((string) $metadata->filename);
    }
}
