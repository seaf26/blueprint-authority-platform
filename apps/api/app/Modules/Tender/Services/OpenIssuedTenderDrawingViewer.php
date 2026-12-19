<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\Design\Services\RequestDesignRevisionViewer;

/**
 * Owner request 19 Dec 2026: a bidder sees an issued DWG or DXF tender drawing as a drawing, in the same Autodesk viewer
 * the design pages use. Only a drawing pinned on the tender documents this account can read is opened.
 */
final readonly class OpenIssuedTenderDrawingViewer
{
    public function __construct(private ReadIssuedTenderDocuments $issuedDocuments, private RequestDesignRevisionViewer $viewer) {}

    /** @return array{status:string,viewer?:array<string,mixed>} */
    public function execute(User $user, string $tenderId, string $fileVersionId, bool $retry = false): array
    {
        $issued = $this->issuedDocuments->execute($user, $tenderId);
        if ($issued['status'] !== 'ready') {
            return ['status' => 'not-found'];
        }
        foreach ($issued['data']['documents'] as $document) {
            if ($document['file_version_id'] === $fileVersionId && isset($document['source'])) {
                return $this->viewer->openIssuedTenderFile($user, $issued['data']['project_id'], $document['source']['drawing_id'],
                    $document['source']['revision_id'], $fileVersionId, $retry);
            }
        }

        return ['status' => 'not-found'];
    }
}
