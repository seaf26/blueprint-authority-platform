<?php

namespace App\Modules\Design\Services\Autodesk;

use GuzzleHttp\Psr7\Utils;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Autodesk Platform Services client (2-legged OAuth, OSS signed upload, Model Derivative SVF2).
 *
 * NOT YET VERIFIED AGAINST LIVE AUTODESK: no credentials exist yet, so endpoint paths and payloads follow
 * Autodesk's documented shapes but have only been exercised through the fake gateway in tests. Verify with a
 * live walkthrough before first use (spec 300, "Deferred verification").
 */
final class HttpAutodeskViewerGateway implements AutodeskViewerGateway
{
    private const SERVER_SCOPE = 'bucket:create bucket:read data:read data:write data:create';

    private const VIEWER_SCOPE = 'viewables:read';

    public function isConfigured(): bool
    {
        return config('services.autodesk.enabled') === true
            && $this->setting('client_id') !== null
            && $this->setting('client_secret') !== null
            && $this->setting('bucket') !== null;
    }

    public function uploadObject(string $objectKey, mixed $stream): string
    {
        $bucket = $this->requiredSetting('bucket');
        $token = $this->token(self::SERVER_SCOPE)['access_token'];
        $this->ensureBucket($token, $bucket);

        $base = $this->baseUrl().'/oss/v2/buckets/'.rawurlencode($bucket).'/objects/'.rawurlencode($objectKey);
        $signed = $this->guard(fn (): Response => $this->api($token)->get($base.'/signeds3upload', ['minutesExpiration' => 15]));
        $uploadKey = $signed->json('uploadKey');
        $url = $signed->json('urls.0');
        if (! is_string($uploadKey) || $uploadKey === '' || ! is_string($url) || $url === '') {
            throw new AutodeskViewerException('upload-not-started');
        }

        // The signed storage address needs no Autodesk credential and must not receive one.
        $this->guard(fn (): Response => Http::withBody(Utils::streamFor($stream), 'application/octet-stream')->timeout(300)->put($url));

        $completed = $this->guard(fn (): Response => $this->api($token)->post($base.'/signeds3upload', ['uploadKey' => $uploadKey]));
        $objectId = $completed->json('objectId');
        if (! is_string($objectId) || $objectId === '') {
            throw new AutodeskViewerException('upload-not-completed');
        }

        return rtrim(strtr(base64_encode($objectId), '+/', '-_'), '=');
    }

    public function viewerRegion(): string
    {
        return strtoupper($this->setting('region') ?? 'US') === 'EMEA' ? 'EMEA' : 'US';
    }

    public function startTranslation(string $urn): void
    {
        $token = $this->token(self::SERVER_SCOPE)['access_token'];
        $this->guard(fn (): Response => $this->api($token)->post($this->baseUrl().'/modelderivative/v2/designdata/job', [
            'input' => ['urn' => $urn],
            'output' => ['formats' => [['type' => 'svf2', 'views' => ['2d', '3d']]]],
        ]));
    }

    public function translationState(string $urn): string
    {
        $token = $this->token(self::SERVER_SCOPE)['access_token'];
        try {
            $response = $this->api($token)->get($this->baseUrl().'/modelderivative/v2/designdata/'.rawurlencode($urn).'/manifest');
        } catch (Throwable $exception) {
            throw new AutodeskViewerException('provider-unreachable', $exception);
        }
        if ($response->status() === 404) {
            return 'pending';
        }
        if (! $response->successful()) {
            throw new AutodeskViewerException('manifest-status-'.$response->status());
        }

        return match ($response->json('status')) {
            'success' => 'ready',
            'failed', 'timeout' => 'failed',
            default => 'pending',
        };
    }

    public function viewerToken(): array
    {
        return $this->token(self::VIEWER_SCOPE);
    }

    /** @return array{access_token: string, expires_in: int} */
    private function token(string $scope): array
    {
        $response = $this->guard(fn (): Response => Http::asForm()
            ->withBasicAuth($this->requiredSetting('client_id'), $this->requiredSetting('client_secret'))
            ->timeout(20)
            ->post($this->baseUrl().'/authentication/v2/token', ['grant_type' => 'client_credentials', 'scope' => $scope]));

        $accessToken = $response->json('access_token');
        $expiresIn = $response->json('expires_in');
        if (! is_string($accessToken) || $accessToken === '' || ! is_int($expiresIn)) {
            throw new AutodeskViewerException('token-malformed');
        }

        return ['access_token' => $accessToken, 'expires_in' => $expiresIn];
    }

    private function ensureBucket(string $token, string $bucket): void
    {
        try {
            $response = $this->api($token)->post($this->baseUrl().'/oss/v2/buckets', [
                'bucketKey' => $bucket,
                'access' => 'full',
                'policyKey' => 'persistent',
            ]);
        } catch (Throwable $exception) {
            throw new AutodeskViewerException('provider-unreachable', $exception);
        }
        // 409 means the bucket already exists, which is the normal case after the first conversion.
        if (! $response->successful() && $response->status() !== 409) {
            throw new AutodeskViewerException('bucket-status-'.$response->status());
        }
    }

    private function api(string $token): PendingRequest
    {
        return Http::withToken($token)
            ->withHeaders(['x-ads-region' => $this->viewerRegion()])
            ->acceptJson()
            ->timeout(60);
    }

    /** @param  callable(): Response  $call */
    private function guard(callable $call): Response
    {
        try {
            $response = $call();
        } catch (Throwable $exception) {
            throw new AutodeskViewerException('provider-unreachable', $exception);
        }
        if (! $response->successful()) {
            throw new AutodeskViewerException('provider-status-'.$response->status());
        }

        return $response;
    }

    private function baseUrl(): string
    {
        return rtrim($this->setting('base_url') ?? 'https://developer.api.autodesk.com', '/');
    }

    private function setting(string $key): ?string
    {
        $value = config('services.autodesk.'.$key);

        return is_string($value) && trim($value) !== '' ? trim($value) : null;
    }

    private function requiredSetting(string $key): string
    {
        return $this->setting($key) ?? throw new AutodeskViewerException('not-configured');
    }
}
