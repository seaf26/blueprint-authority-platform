<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\Design\Repositories\Contracts\DesignCommentRepository;
use App\Modules\IdentityAccess\Projects\ProjectReadReferenceReader;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Str;

final readonly class ListProjectDesignComments
{
    private const PAGE_SIZE_DEFAULT = 25;

    private const PAGE_SIZE_MAX = 100;

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ProjectReadReferenceReader $projects,
        private DesignCommentRepository $comments,
        private DesignCommentReadAccess $readAccess,
    ) {}

    /** @return array{status:string,body:array<string,mixed>} */
    public function forCurrentUser(User $user, string $projectId, mixed $pageSizeValue, mixed $cursorValue): array
    {
        $account = $this->authority->customerAccountFor($user);
        $project = $this->projects->find($projectId);
        if ($account === null || $project === null || ! $this->readAccess->canAccessProject($user, $projectId)) {
            return ['status' => 'inaccessible', 'body' => $this->error('COMMENT_INBOX_NOT_AVAILABLE')];
        }

        $pageSize = $pageSizeValue ?? self::PAGE_SIZE_DEFAULT;
        if ((! is_string($pageSize) && ! is_int($pageSize)) || filter_var($pageSize, FILTER_VALIDATE_INT) === false
            || (int) $pageSize < 1 || (int) $pageSize > self::PAGE_SIZE_MAX) {
            return ['status' => 'invalid', 'body' => $this->error('INVALID_PAGE_SIZE')];
        }
        $pageSize = (int) $pageSize;

        $afterId = null;
        if ($cursorValue !== null) {
            if (! is_string($cursorValue) || strlen($cursorValue) > 512) {
                return ['status' => 'invalid', 'body' => $this->error('INVALID_CURSOR')];
            }
            $afterId = $this->decodeCursor($cursorValue, (string) $user->getAuthIdentifier(), $account->id, $projectId, $pageSize);
            if ($afterId === null) {
                return ['status' => 'invalid', 'body' => $this->error('INVALID_CURSOR')];
            }
        }

        $visibleDisciplines = $this->readAccess->visibleDisciplines($user, $projectId);
        $items = [];
        $lastScannedId = $afterId;
        while (count($items) < $pageSize) {
            $batch = $this->comments->listCandidatesForProject($projectId, $visibleDisciplines, $account->id, $lastScannedId, 100);
            if ($batch === []) {
                break;
            }
            foreach ($batch as $candidate) {
                if (! is_string($candidate['id'] ?? null)) {
                    break 2;
                }
                $lastScannedId = $candidate['id'];
                $viewerActions = $this->readAccess->viewerActions($user, $projectId, $candidate);
                if (! $this->readAccess->canRead($user, $projectId, $candidate)) {
                    continue;
                }

                $viewerSide = match ($account->id) {
                    $candidate['assigned_engineer_customer_account_id'] => 'engineer',
                    $candidate['assigned_reviewer_customer_account_id'] => 'reviewer',
                    default => 'workspace',
                };
                $items[] = [
                    'id' => $candidate['id'],
                    'projectId' => $candidate['project_id'],
                    'drawingId' => $candidate['drawing_id'],
                    'drawingNumber' => $candidate['drawing_number'],
                    'discipline' => $candidate['discipline'],
                    'revisionId' => $candidate['revision_id'],
                    'latestCorrectingRevisionId' => $candidate['latest_correcting_revision_id'],
                    'classification' => $candidate['classification'],
                    'text' => $candidate['text'],
                    'anchor' => DesignCommentAnchor::decode($candidate['anchor'] ?? null),
                    'state' => $candidate['state'],
                    'assignedReviewerCustomerAccountId' => $candidate['assigned_reviewer_customer_account_id'],
                    'assignedEngineerCustomerAccountId' => $candidate['assigned_engineer_customer_account_id'],
                    'viewerSide' => $viewerSide,
                    'viewerActions' => $viewerActions,
                    'recordVersion' => (int) $candidate['record_version'],
                    'businessVersion' => (int) $candidate['business_revision'],
                    'recordedAt' => $candidate['recorded_at'] instanceof \DateTimeInterface
                        ? $candidate['recorded_at']->format(DATE_ATOM)
                        : (string) $candidate['recorded_at'],
                ];
                if (count($items) >= $pageSize) {
                    break;
                }
            }
            if (count($batch) < 100) {
                break;
            }
        }

        $hasMore = $lastScannedId !== null
            && $this->comments->listCandidatesForProject($projectId, $visibleDisciplines, $account->id, $lastScannedId, 1) !== [];

        return ['status' => 'available', 'body' => [
            'data' => ['projectId' => $projectId, 'comments' => $items],
            'page' => [
                'itemCount' => count($items),
                'nextCursor' => $hasMore
                    ? $this->encodeCursor($lastScannedId, (string) $user->getAuthIdentifier(), $account->id, $projectId, $pageSize)
                    : null,
            ],
            'meta' => $this->meta(),
        ]];
    }

    private function encodeCursor(string $lastId, string $userId, string $accountId, string $projectId, int $pageSize): string
    {
        $payload = json_encode(['v' => 1, 'last' => $lastId, 'user' => $userId, 'account' => $accountId, 'project' => $projectId, 'size' => $pageSize], JSON_THROW_ON_ERROR);
        $encoded = rtrim(strtr(base64_encode($payload), '+/', '-_'), '=');

        return 'dc1_'.$encoded.'.'.hash_hmac('sha256', $encoded, (string) config('app.key'));
    }

    private function decodeCursor(string $cursor, string $userId, string $accountId, string $projectId, int $pageSize): ?string
    {
        if (! preg_match('/^dc1_([A-Za-z0-9_-]+)\.([a-f0-9]{64})$/', $cursor, $matches)
            || ! hash_equals(hash_hmac('sha256', $matches[1], (string) config('app.key')), $matches[2])) {
            return null;
        }
        $raw = base64_decode(strtr($matches[1], '-_', '+/'), true);
        if (! is_string($raw)) {
            return null;
        }
        try {
            $payload = json_decode($raw, true, 8, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            return null;
        }
        if (! is_array($payload) || ($payload['v'] ?? null) !== 1 || ($payload['user'] ?? null) !== $userId
            || ($payload['account'] ?? null) !== $accountId || ($payload['project'] ?? null) !== $projectId
            || ($payload['size'] ?? null) !== $pageSize || ! is_string($payload['last'] ?? null) || ! Str::isUuid($payload['last'])) {
            return null;
        }

        return $payload['last'];
    }

    /** @return array<string,mixed> */
    private function error(string $code): array
    {
        return [
            'error' => ['code' => $code, 'message' => 'The Design comment inbox is unavailable.', 'retryable' => false],
            'meta' => $this->meta(),
        ];
    }

    /** @return array{correlation_id:string,data_as_of:string,source_version:int} */
    private function meta(): array
    {
        return ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1];
    }
}
