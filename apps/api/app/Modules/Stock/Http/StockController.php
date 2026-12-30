<?php

namespace App\Modules\Stock\Http;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Stock\StockCounts;
use App\Modules\Stock\StockDeliveries;
use App\Modules\Stock\StockIssues;
use App\Modules\Stock\StockItemLinks;
use App\Modules\Stock\StockMoveRequests;
use App\Modules\Stock\StockMoves;
use App\Modules\Stock\StockPlanReader;
use App\Modules\Stock\StockReader;
use App\Modules\Stock\StockReturns;
use App\Modules\Stock\StockSetup;
use App\Modules\Stock\StockUseQuestions;
use App\Modules\Stock\StockWarnings;
use App\Modules\Stock\StockWaste;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** A contractor company's own stores (specs 366, 372, 380 and 381). Everyone outside the company gets 404 for every address here. */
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
        $file = $this->photoFile($request);

        return $this->respond($file === null ? ['status' => 'invalid'] : $deliveries->addPhoto($this->person($request), $receiptId, $file));
    }

    public function photo(Request $request, string $receiptId, StockDeliveries $deliveries): JsonResponse|StreamedResponse
    {
        return $this->photoResponse($deliveries->openPhoto($this->person($request), $receiptId), 'delivery-note');
    }

    public function setLimit(Request $request, StockSetup $setup): JsonResponse
    {
        [$input, $version] = $this->versioned($request);

        return $this->respond($setup->setLimit($this->person($request), $input, $version));
    }

    public function createReturn(Request $request, string $storeId, StockReturns $returns): JsonResponse
    {
        return $this->respond($returns->create($this->person($request), $storeId, $request->json()->all()));
    }

    public function takeBackReturn(Request $request, string $returnId, StockReturns $returns): JsonResponse
    {
        return $this->respond($returns->takeBack($this->person($request), $returnId, $request->json()->all()));
    }

    public function sendMove(Request $request, string $storeId, StockMoves $moves): JsonResponse
    {
        return $this->respond($moves->send($this->person($request), $storeId, $request->json()->all()));
    }

    public function moveStep(Request $request, string $moveId, string $step, StockMoves $moves): JsonResponse
    {
        $input = $request->json()->all();
        $user = $this->person($request);

        return $this->respond(match ($step) {
            'receive' => $moves->receive($user, $moveId, $input),
            'settle' => $moves->settle($user, $moveId, $input),
            'approve' => $moves->decide($user, $moveId, $input, true),
            'reopen' => $moves->decide($user, $moveId, $input, false),
            default => $moves->takeBack($user, $moveId, $input),
        });
    }

    public function setLevel(Request $request, string $storeId, StockWarnings $warnings): JsonResponse
    {
        [$input, $version] = $this->versioned($request);

        return $this->respond($warnings->setLevel($this->person($request), $storeId, $input, $version));
    }

    public function addUseByDate(Request $request, string $storeId, StockWarnings $warnings): JsonResponse
    {
        return $this->respond($warnings->addDate($this->person($request), $storeId, $request->json()->all()));
    }

    public function closeUseByDate(Request $request, string $dateId, StockWarnings $warnings): JsonResponse
    {
        return $this->respond($warnings->closeDate($this->person($request), $dateId, $request->json()->all()));
    }

    public function askStore(Request $request, string $storeId, StockMoveRequests $requests): JsonResponse
    {
        return $this->respond($requests->ask($this->person($request), $storeId, $request->json()->all()));
    }

    public function moveRequestStep(Request $request, string $requestId, string $step, StockMoveRequests $requests): JsonResponse
    {
        $input = $request->json()->all();
        $user = $this->person($request);

        return $this->respond($step === 'decline' ? $requests->decline($user, $requestId, $input) : $requests->cancel($user, $requestId, $input));
    }

    public function planContracts(Request $request, StockPlanReader $plans): JsonResponse
    {
        return $this->respond($plans->contracts($this->person($request)));
    }

    public function plannedUse(Request $request, string $contractId, StockPlanReader $plans): JsonResponse
    {
        return $this->respond($plans->page($this->person($request), $contractId));
    }

    public function linkItem(Request $request, string $contractId, StockItemLinks $links): JsonResponse
    {
        [$input, $version] = $this->versioned($request);

        return $this->respond($links->save($this->person($request), $contractId, $input, $version));
    }

    public function askAboutUse(Request $request, string $storeId, StockUseQuestions $questions): JsonResponse
    {
        return $this->respond($questions->ask($this->person($request), $storeId, $request->json()->all()));
    }

    public function useQuestionStep(Request $request, string $questionId, string $step, StockUseQuestions $questions): JsonResponse
    {
        $input = $request->json()->all();
        $user = $this->person($request);

        return $this->respond($step === 'answer' ? $questions->answer($user, $questionId, $input) : $questions->withdraw($user, $questionId, $input));
    }

    public function startStocktake(Request $request, string $storeId, StockCounts $counts): JsonResponse
    {
        return $this->respond($counts->start($this->person($request), $storeId, $request->json()->all()));
    }

    public function stocktakeStep(Request $request, string $countId, string $step, StockCounts $counts): JsonResponse
    {
        $input = $request->json()->all();
        $user = $this->person($request);

        return $this->respond(match ($step) {
            'submit' => $counts->submit($user, $countId, $input),
            'explain' => $counts->explain($user, $countId, $input),
            'approve' => $counts->approve($user, $countId, $input),
            'recount' => $counts->askAgain($user, $countId, $input),
            default => $counts->cancel($user, $countId, $input),
        });
    }

    public function recordWaste(Request $request, string $storeId, StockWaste $waste): JsonResponse
    {
        return $this->respond($waste->create($this->person($request), $storeId, $request->json()->all()));
    }

    public function wasteStep(Request $request, string $wasteId, string $step, StockWaste $waste): JsonResponse
    {
        $input = $request->json()->all();
        $user = $this->person($request);

        return $this->respond(match ($step) {
            'approve' => $waste->approve($user, $wasteId, $input),
            'refuse' => $waste->refuse($user, $wasteId, $input),
            default => $waste->takeBack($user, $wasteId, $input),
        });
    }

    public function addWastePhoto(Request $request, string $wasteId, StockWaste $waste): JsonResponse
    {
        $file = $this->photoFile($request);

        return $this->respond($file === null ? ['status' => 'invalid'] : $waste->addPhoto($this->person($request), $wasteId, $file));
    }

    public function wastePhoto(Request $request, string $wasteId, StockWaste $waste): JsonResponse|StreamedResponse
    {
        return $this->photoResponse($waste->openPhoto($this->person($request), $wasteId), 'waste-photo');
    }

    /** The one file of a photo request, null when anything else was sent. */
    private function photoFile(Request $request): ?UploadedFile
    {
        $file = $request->file('file');

        return $file instanceof UploadedFile && $file->isValid() && $file->getSize() <= self::PHOTO_KILOBYTES * 1024 && array_keys($request->all()) === ['file'] ? $file : null;
    }

    /** @param  array<string,mixed>  $result */
    private function photoResponse(array $result, string $name): JsonResponse|StreamedResponse
    {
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
            'Content-Type' => $result['mediaType'], 'Content-Disposition' => 'inline; filename="'.$name.'"',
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
            'moreThanGiven' => ['MORE_THAN_GIVEN', 'This is more than is still at the work for this BOQ item.', 422],
            'alreadyReturned' => ['ALREADY_RETURNED', 'Part of it was already sent back or recorded as broken. Undo that record first.', 409],
            'alreadyAsked' => ['ALREADY_ASKED', 'This store was already asked for this material.', 409],
            'unitDiffers' => ['UNIT_DIFFERS', 'The units are not the same.', 422],
            'questionOpen' => ['QUESTION_OPEN', 'This was already asked and waits for an answer.', 409],
            'nothingToAsk' => ['NOTHING_TO_ASK', 'Nothing above the plan is left without an explanation.', 409],
            'noneInStore' => ['NONE_IN_STORE', 'The store holds none of this material.', 409],
            'countOpen' => ['COUNT_OPEN', 'This store is being counted. Finish that count first.', 409],
            'ownRecord' => ['OWN_RECORD', 'You made this record, so somebody else has to decide.', 403],
            'photoNeeded' => ['PHOTO_NEEDED', 'Waste needs a photo before it can be approved.', 409],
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
