<?php

namespace App\Modules\Stock\Http;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Stock\StockDeliveries;
use App\Modules\Stock\StockIssues;
use App\Modules\Stock\StockReader;
use App\Modules\Stock\StockSetup;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** A contractor company's own stores (spec 366). Everyone outside the company gets 404 for every address here. */
final class StockController extends Controller
{
    private const PHOTO_KILOBYTES = 10240;

    public function overview(Request $request, StockReader $reader): JsonResponse
    {
        return $this->respond($reader->overview($this->person($request)));
    }

    public function store(Request $request, string $storeId, StockReader $reader): JsonResponse
    {
        return $this->respond($reader->storePage($this->person($request), $storeId));
    }

    public function movements(Request $request, string $storeId, string $materialId, StockReader $reader): JsonResponse
    {
        return $this->respond($reader->movements($this->person($request), $storeId, $materialId));
    }

    public function openStore(Request $request, StockSetup $setup): JsonResponse
    {
        return $this->respond($setup->openStore($this->person($request), $request->json()->all()));
    }

    public function changeStore(Request $request, string $storeId, StockSetup $setup): JsonResponse
    {
        [$input, $version] = $this->versioned($request);

        return $this->respond($setup->changeStore($this->person($request), $storeId, $input, $version));
    }

    public function addMaterial(Request $request, StockSetup $setup): JsonResponse
    {
        return $this->respond($setup->saveMaterial($this->person($request), null, $request->json()->all(), 0));
    }

    public function changeMaterial(Request $request, string $materialId, StockSetup $setup): JsonResponse
    {
        [$input, $version] = $this->versioned($request);

        return $this->respond($setup->saveMaterial($this->person($request), $materialId, $input, $version));
    }

    public function count(Request $request, string $storeId, StockSetup $setup): JsonResponse
    {
        return $this->respond($setup->count($this->person($request), $storeId, $request->json()->all()));
    }

    public function plan(Request $request, string $storeId, StockSetup $setup): JsonResponse
    {
        [$input, $version] = $this->versioned($request);

        return $this->respond($setup->plan($this->person($request), $storeId, $input, $version));
    }

    public function receive(Request $request, string $storeId, StockDeliveries $deliveries): JsonResponse
    {
        return $this->respond($deliveries->receive($this->person($request), $storeId, $request->json()->all()));
    }

    public function receiptStep(Request $request, string $receiptId, string $step, StockDeliveries $deliveries): JsonResponse
    {
        $input = $request->json()->all();
        $user = $this->person($request);

        return $this->respond(match ($step) {
            'inspect' => $deliveries->requestInspection($user, $receiptId, $input),
            'settle' => $deliveries->settle($user, $receiptId, $input),
            default => $deliveries->takeBack($user, $receiptId, $input),
        });
    }

    public function addPhoto(Request $request, string $receiptId, StockDeliveries $deliveries): JsonResponse
    {
        $file = $request->file('file');
        if (! $file instanceof UploadedFile || ! $file->isValid() || $file->getSize() > self::PHOTO_KILOBYTES * 1024 || array_keys($request->all()) !== ['file']) {
            return $this->respond(['status' => 'invalid']);
        }

        return $this->respond($deliveries->addPhoto($this->person($request), $receiptId, $file));
    }

    public function photo(Request $request, string $receiptId, StockDeliveries $deliveries): JsonResponse|StreamedResponse
    {
        $result = $deliveries->openPhoto($this->person($request), $receiptId);
        if ($result['status'] !== 'ready') {
            return $this->respond($result);
        }
        $stream = $result['stream'];

        return response()->stream(function () use ($stream): void {
            try {
                fpassthru($stream);
            } finally {
                fclose($stream);
            }
        }, 200, [
            'Content-Type' => $result['mediaType'], 'Content-Disposition' => 'inline; filename="delivery-note"',
            'X-Content-Type-Options' => 'nosniff', 'Cache-Control' => 'private, no-store, max-age=0',
        ]);
    }

    public function createIssue(Request $request, string $storeId, StockIssues $issues): JsonResponse
    {
        return $this->respond($issues->create($this->person($request), $storeId, $request->json()->all()));
    }

    public function issueStep(Request $request, string $issueId, string $step, StockIssues $issues): JsonResponse
    {
        $input = $request->json()->all();
        $user = $this->person($request);

        return $this->respond(match ($step) {
            'hand-over' => $issues->handOver($user, $issueId, $input),
            'confirm' => $issues->confirm($user, $issueId, $input),
            'cancel' => $issues->cancel($user, $issueId, $input),
            default => $issues->takeBack($user, $issueId, $input),
        });
    }

    private function person(Request $request): User
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        return $user;
    }

    /** The body without its recordVersion; a missing or odd version never matches a saved one. @return array{0:array<string,mixed>,1:int} */
    private function versioned(Request $request): array
    {
        $input = $request->json()->all();
        $version = is_int($input['recordVersion'] ?? null) ? $input['recordVersion'] : -1;
        unset($input['recordVersion']);

        return [$input, $version];
    }

    /** @param  array<string,mixed>  $result */
    private function respond(array $result): JsonResponse
    {
        [$code, $message, $status] = match ($result['status']) {
            'ready', 'saved' => ['', '', 200],
            'conflict' => ['VERSION_CONFLICT', 'Someone changed this first. Reload and try again.', 409],
            'duplicateName' => ['DUPLICATE_NAME', 'Your list already has a material with this name.', 409],
            'duplicateStore' => ['DUPLICATE_STORE', 'This place already has a store.', 409],
            'inUse' => ['IN_USE', 'It still holds material or has open work.', 409],
            'unitFixed' => ['UNIT_FIXED', 'The unit cannot change once the material was used.', 409],
            'alreadyCounted' => ['ALREADY_COUNTED', 'The opening count is closed after the first delivery or hand-over.', 409],
            'wrongState' => ['WRONG_STATE', 'This step is not open any more. Reload the page.', 409],
            'notAnswered' => ['NOT_ANSWERED', 'The consultant has not answered the inspection request yet.', 409],
            'siteNotOpen' => ['SITE_NOT_OPEN', 'Site forms are not open on this contract yet.', 409],
            'samePerson' => ['SAME_PERSON', 'The person who handed it over cannot confirm it. Ask the Site Manager.', 403],
            'notEnough' => ['NOT_ENOUGH', 'The store does not hold that much.', 422],
            'reasonNeeded' => ['REASON_NEEDED', 'This is more than planned. Write a reason.', 422],
            'invalid' => ['VALIDATION_FAILED', 'Some values are not allowed.', 422],
            'denied' => ['FORBIDDEN', 'Your role cannot do this step.', 403],
            'unavailable' => ['UNAVAILABLE', 'The file cannot be opened now.', 503],
            default => ['NOT_FOUND', 'Not found in your company.', 404],
        };
        if ($status === 200) {
            return response()->json(['data' => $result['result'] ?? []])->header('Cache-Control', 'private, no-store');
        }

        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => $status === 503]
            + (isset($result['details']) ? ['details' => $result['details']] : [])], $status);
    }
}
