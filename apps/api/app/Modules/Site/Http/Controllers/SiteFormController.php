<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Forms\SiteFormCatalogue;
use App\Modules\Site\Services\SiteForms;
use App\Modules\Site\Services\SiteRecordPapers;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Site paper forms (owner request 2026-12-08): definitions, list, open, save, submit, reply and close. */
final class SiteFormController extends Controller
{
    public function definitions(): JsonResponse
    {
        return response()->json(['data' => ['forms' => array_values(SiteFormCatalogue::all())]])
            ->header('Cache-Control', 'private, max-age=300');
    }

    public function index(Request $request, string $contractId, SiteForms $forms): JsonResponse
    {
        $user = $request->user();
        $type = $request->query('type');
        $extra = array_diff(array_keys($request->query()), ['type']);
        if (! $user instanceof User || $extra !== [] || $type !== null && (! is_string($type) || SiteFormCatalogue::find($type) === null)) {
            return $this->error('NOT_FOUND', 'Site forms are not available.', 404);
        }
        $result = $forms->list($user, $contractId, $type);

        return $result['status'] === 'ready'
            ? $this->ok($result['result'] ?? [])
            : $this->error('NOT_FOUND', 'Site forms are not available.', 404);
    }

    public function store(Request $request, string $contractId, SiteForms $forms): JsonResponse
    {
        $user = $request->user();
        $input = $request->json()->all();
        if (! $user instanceof User || array_keys($input) !== ['formType'] || ! is_string($input['formType'])) {
            return $this->error('VALIDATION_FAILED', 'Send only formType.', 422);
        }

        return $this->respond($forms->create($user, $contractId, $input['formType']), 201);
    }

    public function show(Request $request, string $contractId, string $formId, SiteForms $forms): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User || $request->query() !== []) {
            return $this->error('NOT_FOUND', 'The form is not available.', 404);
        }

        return $this->respond($forms->read($user, $contractId, $formId));
    }

    public function update(Request $request, string $contractId, string $formId, SiteForms $forms): JsonResponse
    {
        [$user, $version, $input] = $this->command($request, ['content', 'recordVersion']);
        if ($user === null) {
            return $this->error('VALIDATION_FAILED', 'Send recordVersion and content.', 422);
        }

        return $this->respond($forms->save($user, $contractId, $formId, $input['content'], $version));
    }

    public function submit(Request $request, string $contractId, string $formId, SiteForms $forms): JsonResponse
    {
        [$user, $version] = $this->command($request, ['recordVersion']);
        if ($user === null) {
            return $this->error('VALIDATION_FAILED', 'Send recordVersion.', 422);
        }

        return $this->respond($forms->submit($user, $contractId, $formId, $version));
    }

    public function reply(Request $request, string $contractId, string $formId, SiteForms $forms): JsonResponse
    {
        [$user, $version, $input] = $this->command($request, ['recordVersion', 'reply']);
        if ($user === null) {
            return $this->error('VALIDATION_FAILED', 'Send recordVersion and reply.', 422);
        }

        return $this->respond($forms->reply($user, $contractId, $formId, $input['reply'], $version));
    }

    public function close(Request $request, string $contractId, string $formId, SiteForms $forms): JsonResponse
    {
        [$user, $version, $input] = $this->command($request, ['close', 'recordVersion']);
        if ($user === null) {
            return $this->error('VALIDATION_FAILED', 'Send recordVersion and close.', 422);
        }

        return $this->respond($forms->close($user, $contractId, $formId, $input['close'], $version));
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

    /** @param  array{status:string,result?:array<string,mixed>,missing?:list<string>}  $result */
    private function respond(array $result, int $okStatus = 200): JsonResponse
    {
        return match ($result['status']) {
            'created' => $this->ok($result['result'] ?? [], 201),
            'saved', 'ready' => $this->ok($result['result'] ?? [], $okStatus === 201 ? 200 : $okStatus),
            'conflict' => $this->error('VERSION_CONFLICT', 'The form changed. Reload and try again.', 409),
            'locked' => $this->error('FORM_STEP_CLOSED', 'This step of the form is already done.', 409),
            'incomplete' => response()->json(['error' => [
                'code' => 'FORM_INCOMPLETE', 'message' => 'Fill in the required fields first.', 'retryable' => false,
                'details' => ['missing' => $result['missing'] ?? []],
            ]], 422),
            'invalid' => $this->error('VALIDATION_FAILED', 'Some values are not allowed for this form.', 422),
            'unknown-type' => $this->error('VALIDATION_FAILED', 'Unknown form type.', 422),
            'denied' => $this->error('FORBIDDEN', 'Your role on this contract cannot do this step.', 403),
            default => $this->error('NOT_FOUND', 'The form is not available.', 404),
        };
    }

    /** Every submitted inspection request on the contract with its result, for the printed IR log (AMC #28). */
    public function inspectionRegister(Request $request, string $contractId, SiteRecordPapers $papers): JsonResponse
    {
        $user = $request->user();
        $result = $user instanceof User && $request->query() === [] ? $papers->inspectionRequests($user, $contractId) : ['status' => 'inaccessible'];

        return $result['status'] === 'ready' ? $this->ok(['items' => $result['items'] ?? []]) : $this->error('NOT_FOUND', 'The register is not available.', 404);
    }

    /** Every issued meeting minutes on the contract, with names, for the printed minutes (spec 340). */
    public function meetingRegister(Request $request, string $contractId, SiteRecordPapers $papers): JsonResponse
    {
        $user = $request->user();
        $result = $user instanceof User && $request->query() === [] ? $papers->meetingMinutes($user, $contractId) : ['status' => 'inaccessible'];

        return $result['status'] === 'ready' ? $this->ok(['items' => $result['items'] ?? []]) : $this->error('NOT_FOUND', 'The register is not available.', 404);
    }

    /** The contract's bill of quantities lines, for the BOQ item picker on the site forms (spec 340). */
    public function workItems(Request $request, string $contractId, SiteForms $forms): JsonResponse
    {
        $user = $request->user();
        $items = $user instanceof User && $request->query() === [] ? $forms->workItems($user, $contractId) : null;

        return $items === null ? $this->error('NOT_FOUND', 'The contract is not available.', 404) : $this->ok(['items' => $items]);
    }

    /** Every RFI on the contract with its answer, for the printed RFI (AMC #4). */
    public function rfiRegister(Request $request, string $contractId, SiteRecordPapers $papers): JsonResponse
    {
        $user = $request->user();
        $result = $user instanceof User && $request->query() === [] ? $papers->rfis($user, $contractId) : ['status' => 'inaccessible'];

        return $result['status'] === 'ready' ? $this->ok(['items' => $result['items'] ?? []]) : $this->error('NOT_FOUND', 'The register is not available.', 404);
    }

    /** Every contractor shop drawing submitted on the contract with its review, for the drawing submittal (AMC #6). */
    public function drawingRegister(Request $request, string $contractId, SiteRecordPapers $papers): JsonResponse
    {
        $user = $request->user();
        $result = $user instanceof User && $request->query() === [] ? $papers->shopDrawings($user, $contractId) : ['status' => 'inaccessible'];

        return $result['status'] === 'ready' ? $this->ok(['items' => $result['items'] ?? []]) : $this->error('NOT_FOUND', 'The register is not available.', 404);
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
