<?php

namespace App\Modules\Site\Services;

use App\Models\User;

/** Returns one reviewable Site drawing only when it remains in the current Consultant queue. */
final readonly class ReadScopedSiteContractorDrawing
{
    public function __construct(private SiteContractorDrawingReviewQueue $queue) {}

    /** @return array{status:string,data?:array<string,mixed>} */
    public function read(User $user, string $contractId, string $drawingId): array
    {
        $result = $this->queue->list($user, $contractId);
        if ($result['status'] !== 'ready') {
            return ['status' => 'inaccessible'];
        }
        foreach ($result['items'] as $item) {
            if ($item['ref']['recordId'] === $drawingId) {
                return ['status' => 'ready', 'data' => $item];
            }
        }

        return ['status' => 'inaccessible'];
    }
}
