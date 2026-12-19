<?php

namespace App\Modules\Tender\BoqSheet;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** A bidder's prices for the tender's BOQ sheet (spec 358 part 2). */
final class TenderBoqPricingController extends Controller
{
    /** Column titles of the sealed Excel file, in both languages because the committee may read either. */
    private const LABELS = [
        'sheetName' => 'BOQ',
        'currency' => 'Currency / العملة',
        'no' => 'No. / م',
        'description' => 'Description / البيان',
        'unit' => 'Unit / الوحدة',
        'quantity' => 'Quantity / الكمية',
        'rate' => 'Unit rate / سعر الوحدة',
        'amount' => 'Amount / الإجمالي',
        'lineId' => 'Line id (do not change)',
        'kind' => 'Line type',
        'sectionTotal' => 'Section total / إجمالي القسم',
        'grandTotal' => 'Grand total / الإجمالي العام',
    ];

    public function show(Request $request, string $tenderId, TenderBoqPricing $pricing): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User && $request->query() === [] ? $pricing->show($user, $tenderId) : ['status' => 'inaccessible']);
    }

    public function update(Request $request, string $tenderId, TenderBoqPricing $pricing): JsonResponse
    {
        $user = $request->user();
        $input = $request->json()->all();
        $keys = array_keys($input);
        sort($keys);
        if (! $user instanceof User || $keys !== ['rates', 'recordVersion'] || ! is_int($input['recordVersion']) || $input['recordVersion'] < 0) {
            return $this->error('VALIDATION_FAILED', 'Send rates and recordVersion.', 422);
        }

        return $this->respond($pricing->save($user, $tenderId, $input['rates'], $input['recordVersion']));
    }

    public function seal(Request $request, string $tenderId, TenderBoqPricing $pricing): JsonResponse
    {
        $user = $request->user();
        $input = $request->json()->all();
        $keys = array_keys($input);
        sort($keys);
        $commandId = $input['commandId'] ?? null;
        if (! $user instanceof User || $keys !== ['commandId', 'recordVersion'] || ! is_int($input['recordVersion']) || $input['recordVersion'] < 1
            || ! is_string($commandId) || ! preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $commandId)) {
            return $this->error('VALIDATION_FAILED', 'Send commandId and recordVersion.', 422);
        }

        return $this->respond($pricing->seal($user, $tenderId, $commandId, $input['recordVersion'], self::LABELS));
    }

    /** Spec 358: offers from the bidder company's own rate library; nothing is saved. */
    public function libraryMatches(Request $request, string $tenderId, TenderBoqLibraryFill $fill): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User && $request->query() === [] ? $fill->matches($user, $tenderId) : ['status' => 'inaccessible']);
    }

    public function libraryAssist(Request $request, string $tenderId, TenderBoqLibraryFill $fill): JsonResponse
    {
        $user = $request->user();
        $input = $request->json()->all();
        $keys = array_keys($input);
        sort($keys);
        $lineIds = $input['lineIds'] ?? null;
        if (! $user instanceof User || $keys !== ['lineIds', 'locale'] || ! in_array($input['locale'], ['en', 'ar'], true)
            || ! is_array($lineIds) || $lineIds === [] || count($lineIds) > BoqSheetValues::MAX_LINES
            || array_filter($lineIds, static fn (mixed $id): bool => ! is_string($id)) !== []) {
            return $this->error('VALIDATION_FAILED', 'Send lineIds and locale.', 422);
        }

        return $this->respond($fill->assist($user, $tenderId, array_values($lineIds), $input['locale']));
    }

    /** @param  array{status:string,data?:array<string,mixed>,missing?:list<string>}  $result */
    private function respond(array $result): JsonResponse
    {
        if ($result['status'] === 'incomplete') {
            return response()->json(['error' => [
                'code' => 'BOQ_RATES_MISSING', 'message' => 'Some priced lines have no rate.', 'retryable' => false,
                'missingLineIds' => $result['missing'] ?? [],
            ]], 422);
        }

        return match ($result['status']) {
            'ok' => response()->json(['data' => $result['data'] ?? []])->header('Cache-Control', 'private, no-store'),
            'no-sheet' => $this->error('BOQ_SHEET_NOT_USED', 'This tender\'s BOQ was not built in the app.', 404),
            'conflict' => $this->error('VERSION_CONFLICT', 'Your prices changed in another window. Reload and try again.', 409),
            'sealed' => $this->error('BOQ_PRICES_SEALED', 'These prices are already sealed in your financial envelope.', 409),
            'invalid' => $this->error('VALIDATION_FAILED', 'Some rates are not allowed.', 422),
            'window-closed' => $this->error('TENDER_WINDOW_CLOSED', 'The bid deadline has passed.', 422),
            'already-submitted', 'envelope-already-uploaded' => $this->error('BID_ALREADY_SUBMITTED', 'A financial envelope already exists for this bid.', 409),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 'The command id was already used with different prices.', 409),
            'denied' => $this->error('FORBIDDEN', 'Current qualified Estimator bid-submission authority is required.', 403),
            'assistant-limit' => $this->error('ASSISTANT_LIMIT_REACHED', 'This company has used its assistant answers for this month.', 429),
            'assistant-failed' => $this->error('ASSISTANT_UNAVAILABLE', 'The assistant did not answer. Try again.', 503),
            'financial-key-unavailable', 'source-unavailable' => $this->error('SOURCE_UNAVAILABLE', 'The prices could not be sealed now. Try again.', 503),
            default => $this->error('NOT_FOUND', 'Not found.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => $status === 409 || $status === 503]], $status);
    }
}
