<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\SiteItpCompliance;
use App\Modules\Site\Services\SiteItps;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Inspection and Test Plan of a contract (spec 341): overview, one version, draft, save, issue and compliance. */
final class SiteItpController extends Controller
{
    public function index(Request $request, string $contractId, SiteItps $itps): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User && $request->query() === [] ? $itps->overview($user, $contractId) : ['status' => 'inaccessible']);
    }

    public function show(Request $request, string $contractId, string $planId, SiteItps $itps): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User && $request->query() === [] ? $itps->read($user, $contractId, $planId) : ['status' => 'inaccessible']);
    }

    public function store(Request $request, string $contractId, SiteItps $itps): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User || $request->json()->all() !== []) {
            return $this->error('VALIDATION_FAILED', 'Send an empty body.', 422);
        }

        return $this->respond($itps->createDraft($user, $contractId));
    }

    public function update(Request $request, string $contractId, string $planId, SiteItps $itps): JsonResponse
    {
        [$user, $version, $input] = $this->command($request, ['lines', 'recordVersion', 'title']);
        if ($user === null) {
            return $this->error('VALIDATION_FAILED', 'Send recordVersion, title and lines.', 422);
        }

        return $this->respond($itps->save($user, $contractId, $planId, $input['title'], $input['lines'], $version));
    }

    public function issue(Request $request, string $contractId, string $planId, SiteItps $itps): JsonResponse
    {
        [$user, $version] = $this->command($request, ['recordVersion']);
        if ($user === null) {
            return $this->error('VALIDATION_FAILED', 'Send recordVersion.', 422);
        }

        return $this->respond($itps->issue($user, $contractId, $planId, $version));
    }

    public function compliance(Request $request, string $contractId, SiteItpCompliance $compliance): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User && $request->query() === [] ? $compliance->forUser($user, $contractId) : ['status' => 'inaccessible']);
    }

    /**
     * @param  list<string>  $keys  sorted
     * @return array{0:User|null,1:int,2:array<string,mixed>}
     */
    private function command(Request $request, array $keys): array
    {
        $user = $request->user();
        $input = $request->json()->all();
        $given = array_keys($input);
        sort($given);
        $version = $input['recordVersion'] ?? null;
        if (! $user instanceof User || $given !== $keys || ! is_int($version) || $version < 1) {
            return [null, 0, []];
        }

        return [$user, $version, $input];
    }

    /** @param  array{status:string,result?:array<string,mixed>}  $result */
    private function respond(array $result): JsonResponse
    {
        return match ($result['status']) {
            'created' => $this->ok($result['result'] ?? [], 201),
            'saved', 'ready' => $this->ok($result['result'] ?? []),
            'conflict' => $this->error('VERSION_CONFLICT', 'The plan changed, or a draft already exists. Reload and try again.', 409),
            'locked' => $this->error('PLAN_ISSUED', 'An issued plan cannot be changed. Start a new draft.', 409),
            'incomplete' => $this->error('PLAN_EMPTY', 'Add at least one line before issuing.', 422),
            'invalid' => $this->error('VALIDATION_FAILED', 'Some values are not allowed in the plan.', 422),
            'denied' => $this->error('FORBIDDEN', 'Only the consultant site or resident engineer can change the plan.', 403),
            default => $this->error('NOT_FOUND', 'The plan is not available.', 404),
        };
    }

    /** @param  array<string,mixed>  $data */
    private function ok(array $data, int $status = 200): JsonResponse
    {
        return response()->json(['data' => $data], $status)->header('Cache-Control', 'private, no-store');
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
