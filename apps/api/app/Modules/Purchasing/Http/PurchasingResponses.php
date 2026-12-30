<?php

namespace App\Modules\Purchasing\Http;

use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** One way of answering for every Purchasing route (spec 364). */
trait PurchasingResponses
{
    /** @param array{status:string,result?:array<string,mixed>} $outcome */
    private function respond(array $outcome): JsonResponse
    {
        return match ($outcome['status']) {
            'ready', 'created' => response()->json(['data' => $outcome['result'] ?? []], $outcome['status'] === 'created' ? 201 : 200, ['Cache-Control' => 'private, no-store']),
            'denied' => $this->error('FORBIDDEN', 'Your job does not allow this step.', 403),
            'own-request' => $this->error('OWN_REQUEST', 'Nobody approves their own request.', 403),
            'own-choice' => $this->error('OWN_CHOICE', 'Nobody approves their own choice.', 403),
            'conflict' => $this->error('VERSION_CONFLICT', 'This record has changed. Reload it and try again.', 409),
            'duplicate-name' => $this->error('DUPLICATE_NAME', 'A supplier with this name is already on the list.', 409),
            'needs-director' => $this->error('NEEDS_DIRECTOR', 'The request is now above what the BOQ line needs, so it went to the Director.', 409),
            'already-asked' => $this->error('ALREADY_ASKED', 'Suppliers are already being asked for one of these materials.', 409),
            'nobody-to-remind' => $this->error('NOBODY_TO_REMIND', 'Every supplier has answered or was written to today.', 409),
            'has-price-request' => $this->error('HAS_PRICE_REQUEST', 'Suppliers are being asked for prices. Cancel the price request first.', 409),
            'own-change' => $this->error('OWN_CHANGE', 'Nobody approves their own change.', 403),
            'own-order' => $this->error('OWN_ORDER', 'Nobody receives what they ordered.', 403),
            'order-stopped' => $this->error('ORDER_STOPPED', 'This order was closed or cancelled.', 409),
            'same-note' => $this->error('SAME_NOTE', 'A delivery with this note number is already on this order.', 409),
            'store-refused' => $this->error('STORE_REFUSED', 'The store does not allow this step now.', 409),
            'has-deliveries' => $this->error('HAS_DELIVERIES', 'Something already arrived on this order. Close it instead.', 409),
            'below-arrived' => $this->error('BELOW_ARRIVED', 'More than this has already arrived.', 422),
            'more-than-ordered' => $this->error('MORE_THAN_ORDERED', 'This is more than is still open on the order.', 422),
            'store-units-differ' => $this->error('STORE_UNITS_DIFFER', 'The order and the store measure this material in different units.', 422),
            'has-order' => $this->error('HAS_ORDER', 'There is a purchase order for this offer. Cancel the order first.', 409),
            'emailed-today' => $this->error('EMAILED_TODAY', 'The supplier already got this order by email today.', 409),
            'no-email' => $this->error('NO_EMAIL', 'The supplier has no email address on your list.', 422),
            'no-change' => $this->error('NO_CHANGE', 'This is exactly what the supplier already has.', 422),
            'change-reason' => $this->error('CHANGE_REASON', 'Write why the order changes.', 422),
            'not-lowest-reason' => $this->error('NOT_LOWEST_REASON', 'Write why the lowest offer was not chosen.', 422),
            'few-suppliers-reason' => $this->error('FEW_SUPPLIERS_REASON', 'Write why fewer suppliers were asked than the company rule.', 422),
            'reason-required' => $this->error('REASON_REQUIRED', 'Write why the site needs more than the BOQ line needs.', 422),
            'units-differ' => $this->error('UNITS_DIFFER', 'The BOQ line and the library item are measured in different units.', 422),
            'invalid' => $this->error('VALIDATION_FAILED', 'Some values are not allowed.', 422),
            default => $this->error('NOT_FOUND', 'Not found.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status, ['Cache-Control' => 'private, no-store']);
    }

    /**
     * The exact body, or null when a field is missing, unknown or the version is not a whole number.
     *
     * @param  array<string,mixed>  $input
     * @param  list<string>  $required
     * @param  list<string>  $optional
     */
    private function exact(array $input, array $required, array $optional = []): bool
    {
        $keys = array_keys($input);

        return array_diff($required, $keys) === [] && array_diff($keys, $required, $optional) === []
            && (! in_array('recordVersion', $required, true) || (is_int($input['recordVersion']) && $input['recordVersion'] >= 0));
    }

    /** @param callable(User):array{status:string,result?:array<string,mixed>} $work */
    private function run(Request $request, bool $valid, callable $work): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Sign in again.', 401);
        }

        return $this->respond($valid ? $work($user) : ['status' => 'invalid']);
    }
}
