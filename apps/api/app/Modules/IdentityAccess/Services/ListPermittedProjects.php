<?php

namespace App\Modules\IdentityAccess\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Projects\ProjectReadReference;
use App\Modules\IdentityAccess\Projects\ProjectReadReferenceReader;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final readonly class ListPermittedProjects
{
    private const PAGE_SIZE_DEFAULT = 25;

    private const PAGE_SIZE_MAX = 100;

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessGrantRepository $grants,
        private ProjectReadReferenceReader $projects,
        private PermittedProjectAccess $projectAccess,
    ) {}

    /** @return array{status:int,body:array<string,mixed>} */
    public function execute(User $user, Request $request): array
    {
        $query = $request->query();
        $selectors = $this->projectAccess->selectors($query, true);
        if (isset($selectors['error'])) {
            return $this->invalidRequest($selectors['error']);
        }

        $pageSize = $query['page_size'] ?? self::PAGE_SIZE_DEFAULT;
        if ((! is_string($pageSize) && ! is_int($pageSize)) || filter_var($pageSize, FILTER_VALIDATE_INT) === false
            || (int) $pageSize < 1 || (int) $pageSize > self::PAGE_SIZE_MAX) {
            return $this->invalidRequest(['field' => 'page_size', 'code' => 'OUT_OF_RANGE']);
        }
        $pageSize = (int) $pageSize;

        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 403, 'body' => $this->error('UNSUPPORTED_PRINCIPAL', 'This principal is not supported.')];
        }

        $cursor = null;
        if (isset($query['cursor'])) {
            if (! is_string($query['cursor']) || strlen($query['cursor']) > 512) {
                return $this->invalidRequest(['field' => 'cursor', 'code' => 'MALFORMED_CURSOR']);
            }
            $cursor = $this->decodeCursor((string) $query['cursor'], (string) $user->getAuthIdentifier(), $selectors, $pageSize);
            if ($cursor === null) {
                return $this->invalidRequest(['field' => 'cursor', 'code' => 'MALFORMED_CURSOR']);
            }
        }

        $now = now();
        $currentGrants = $this->grants->activeForCustomerAccountAt($account->id, $now);
        $candidateProjectIds = $currentGrants
            ->filter(fn (ScopedAccessGrant $grant): bool => $grant->scope_kind === 'project'
                && in_array('project.read', $grant->permission_ids, true))
            ->pluck('scope_project_id')
            ->filter(fn ($id): bool => is_string($id) && $id !== '')
            ->unique()
            ->sort()
            ->values()
            ->all();

        $items = [];
        $lastId = $cursor;
        while (count($items) < $pageSize) {
            $batch = $this->projects->listAfter($candidateProjectIds, $lastId, 100);
            if ($batch === []) {
                break;
            }
            foreach ($batch as $project) {
                $lastId = $project->id;
                if ($this->projectAccess->allowsWithCurrentGrants($account, $currentGrants, $project, $selectors)) {
                    $items[] = $this->projectData($project);
                    if (count($items) >= $pageSize) {
                        break;
                    }
                }
            }
            if (count($batch) < 100) {
                break;
            }
        }

        $hasMoreCandidates = $lastId !== null && $this->projects->listAfter($candidateProjectIds, $lastId, 1) !== [];
        $nextCursor = count($items) === $pageSize && $hasMoreCandidates
            ? $this->encodeCursor($lastId, (string) $user->getAuthIdentifier(), $selectors, $pageSize)
            : null;

        return ['status' => 200, 'body' => [
            'data' => $items,
            'page' => ['item_count' => count($items), 'next_cursor' => $nextCursor],
            'meta' => $this->meta(),
        ]];
    }

    /** @return array{status:int,body:array<string,mixed>} */
    public function unavailable(): array
    {
        return ['status' => 503, 'body' => $this->error('SOURCE_UNAVAILABLE', 'Required source is unavailable.')];
    }

    /** @return array{id:string,label:string,record_version:int} */
    private function projectData(ProjectReadReference $project): array
    {
        return ['id' => $project->id, 'label' => $project->label, 'record_version' => $project->recordVersion];
    }

    /** @param array{phase?:string,discipline?:string,design_discipline?:string} $selectors */
    private function encodeCursor(string $lastId, string $actorId, array $selectors, int $pageSize): string
    {
        $payload = json_encode(['v' => 1, 'last' => $lastId, 'actor' => $actorId, 'selectors' => $selectors, 'page_size' => $pageSize], JSON_THROW_ON_ERROR);
        $encoded = rtrim(strtr(base64_encode($payload), '+/', '-_'), '=');
        $signature = hash_hmac('sha256', $encoded, (string) config('app.key'));

        return 'c1_'.$encoded.'.'.$signature;
    }

    /** @param array{phase?:string,discipline?:string,design_discipline?:string} $selectors */
    private function decodeCursor(string $cursor, string $actorId, array $selectors, int $pageSize): ?string
    {
        if (! preg_match('/^c1_([A-Za-z0-9_-]+)\.([a-f0-9]{64})$/', $cursor, $matches)) {
            return null;
        }
        if (! hash_equals(hash_hmac('sha256', $matches[1], (string) config('app.key')), $matches[2])) {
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
        if (! is_array($payload) || ($payload['v'] ?? null) !== 1 || ($payload['actor'] ?? null) !== $actorId
            || ($payload['selectors'] ?? null) !== $selectors || ($payload['page_size'] ?? null) !== $pageSize
            || ! is_string($payload['last'] ?? null) || ! Str::isUuid($payload['last'])) {
            return null;
        }

        return $payload['last'];
    }

    /**
     * @param  array{field:string,code:string}  $fieldError
     * @return array{status:int,body:array<string,mixed>}
     */
    private function invalidRequest(array $fieldError): array
    {
        return ['status' => 400, 'body' => $this->error('INVALID_REQUEST', 'Request is invalid.', [$fieldError])];
    }

    /**
     * @param  list<array{field:string,code:string}>  $fieldErrors
     * @return array<string,mixed>
     */
    private function error(string $code, string $message, array $fieldErrors = []): array
    {
        $error = ['code' => $code, 'message' => $message, 'retryable' => false];
        if ($fieldErrors !== []) {
            $error['field_errors'] = $fieldErrors;
        }

        return ['error' => $error, 'meta' => $this->meta()];
    }

    /** @return array{correlation_id:string,data_as_of:string,source_version:int} */
    private function meta(): array
    {
        return ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1];
    }
}
