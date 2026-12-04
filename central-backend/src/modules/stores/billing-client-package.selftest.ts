/**
 * Self-test: zip packaging for billing client download (no Mongo / Nest bootstrap).
 * Run: npx ts-node -r reflect-metadata src/modules/stores/billing-client-package.selftest.ts
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { BillingClientPackageService, findLanIpv4 } from './billing-client-package.service';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

async function main() {
  const artifactDir = mkdtempSync(join(tmpdir(), 'rr-billing-artifact-'));
  const singleDir = mkdtempSync(join(tmpdir(), 'rr-billing-single-'));
  const previousArtifact = process.env.BILLING_CLIENT_ARTIFACT_DIR;
  const previousSingle = process.env.BILLING_CLIENT_SINGLE_EXE_PATH;
  const previousSetup = process.env.BILLING_CLIENT_SETUP_EXE_PATH;
  const previousApi = process.env.PUBLIC_CENTRAL_API_BASE;
  const previousOrigin = process.env.API_PUBLIC_ORIGIN;

  try {
    writeFileSync(join(artifactDir, 'trubill.exe'), Buffer.from('fake-folder-exe'));
    writeFileSync(join(artifactDir, 'readme.txt'), 'hello');
    mkdirSync(join(artifactDir, 'subdir'));
    writeFileSync(join(artifactDir, 'subdir', 'nested.dll'), Buffer.from('dll'));

    const singleExePath = join(singleDir, 'trubill.exe');
    writeFileSync(singleExePath, Buffer.from('fake-single-exe'));
    const setupExePath = join(singleDir, 'setup.exe');
    writeFileSync(setupExePath, Buffer.from('fake-setup-exe'));

    process.env.BILLING_CLIENT_ARTIFACT_DIR = artifactDir;
    process.env.BILLING_CLIENT_SINGLE_EXE_PATH = singleExePath;
    process.env.BILLING_CLIENT_SETUP_EXE_PATH = setupExePath;
    delete process.env.PUBLIC_CENTRAL_API_BASE;
    process.env.API_PUBLIC_ORIGIN = 'https://bridaldev.rrbazaar.in/';

    const storesService = {
      findByCode: async (code: string) => ({
        code: code.trim().toLowerCase(),
        preferCentralOnline: true,
      }),
    };

    const service = new BillingClientPackageService(storesService as never);

    // Uses API_PUBLIC_ORIGIN when PUBLIC_CENTRAL_API_BASE unset
    assert(
      service.resolvePublicApiBase('http://ignored:3000') === 'https://bridaldev.rrbazaar.in',
      'should prefer API_PUBLIC_ORIGIN over request',
    );
    process.env.PUBLIC_CENTRAL_API_BASE = 'https://override.example/';
    assert(
      service.resolvePublicApiBase('http://ignored:3000') === 'https://override.example',
      'should prefer PUBLIC_CENTRAL_API_BASE',
    );
    delete process.env.PUBLIC_CENTRAL_API_BASE;
    delete process.env.API_PUBLIC_ORIGIN;
    assert(
      service.resolvePublicApiBase('https://api.example.com', '192.168.0.151') ===
        'https://api.example.com',
      'non-loopback request host is kept as is',
    );
    assert(
      service.resolvePublicApiBase('http://localhost:3000', null) === 'http://localhost:3000',
      'loopback request host is kept when the machine has no LAN address',
    );

    // A till on another PC cannot reach localhost: swap in the server's LAN IP (same proto + port).
    assert(
      service.resolvePublicApiBase('http://localhost:3001', '192.168.0.151') ===
        'http://192.168.0.151:3001',
      'localhost -> LAN ip',
    );
    assert(
      service.resolvePublicApiBase('http://127.0.0.1:3001', '192.168.0.151') ===
        'http://192.168.0.151:3001',
      '127.0.0.1 -> LAN ip',
    );
    assert(
      service.resolvePublicApiBase('http://[::1]:3001', '192.168.0.151') ===
        'http://192.168.0.151:3001',
      '[::1] -> LAN ip',
    );

    // LAN ip discovery skips virtual adapters and prefers 192.168 over 10.x / 172.x.
    const nic = (address: string, internal = false) => ({
      address,
      family: 'IPv4' as const,
      internal,
      netmask: '255.255.255.0',
      mac: '00:00:00:00:00:00',
      cidr: `${address}/24`,
    });
    assert(
      findLanIpv4({
        'vEthernet (WSL (Hyper-V firewall))': [nic('172.19.80.1')],
        Ethernet: [nic('10.0.0.5')],
        'Wi-Fi': [nic('192.168.0.151')],
        Loopback: [nic('127.0.0.1', true)],
      }) === '192.168.0.151',
      'prefers 192.168 and skips WSL',
    );
    assert(
      findLanIpv4({ 'vEthernet (WSL)': [nic('172.19.80.1')], lo: [nic('127.0.0.1', true)] }) ===
        undefined,
      'no usable LAN adapter -> undefined',
    );
    process.env.API_PUBLIC_ORIGIN = 'https://bridaldev.rrbazaar.in/';

    // format=zip (default)
    const zipResult = await service.buildPackage('Store-001', 2, 'zip');
    assert(
      zipResult.filename === 'trubill-store-001-counter-02.zip',
      `zip filename=${zipResult.filename}`,
    );
    const zip = readFileSync(zipResult.zipPath);
    assert(zip.length > 4 && zip.readUInt32LE(0) === 0x04034b50, 'zip local header magic');
    assert(zip.includes(Buffer.from('.env')), 'zip should include .env');
    assert(zip.includes(Buffer.from('fake-folder-exe')), 'zip should include folder EXE bytes');
    assert(zip.includes(Buffer.from('nested.dll')), 'zip should include nested dll');
    assert(zip.includes(Buffer.from('CENTRAL_API_BASE=https://bridaldev.rrbazaar.in')), 'env api base');
    assert(zip.includes(Buffer.from('STORE_ID=store-001')), 'store id');
    await zipResult.cleanup();

    // format=exe
    const exeResult = await service.buildPackage('Store-001', 2, 'exe');
    assert(
      exeResult.filename === 'trubill-store-001-counter-02-exe.zip',
      `exe filename=${exeResult.filename}`,
    );
    const exeZip = readFileSync(exeResult.zipPath);
    assert(exeZip.includes(Buffer.from('fake-single-exe')), 'exe zip should include single EXE bytes');
    assert(exeZip.includes(Buffer.from('.env')), 'exe zip should include .env');
    assert(!exeZip.includes(Buffer.from('nested.dll')), 'exe zip must not include folder DLLs');
    assert(exeZip.includes(Buffer.from('DEVICE_ID=counter-02')), 'device id');
    assert(exeZip.includes(Buffer.from('POS_COUNTER=2')), 'pos counter');
    assert(exeZip.includes(Buffer.from('PREFER_CENTRAL_ONLINE=true')), 'prefer online');
    await exeResult.cleanup();

    // format=setup
    const setupResult = await service.buildPackage('Store-001', 2, 'setup');
    assert(
      setupResult.filename === 'trubill-store-001-counter-02-setup.zip',
      `setup filename=${setupResult.filename}`,
    );
    const setupZip = readFileSync(setupResult.zipPath);
    assert(setupZip.includes(Buffer.from('fake-setup-exe')), 'setup zip should include setup.exe bytes');
    assert(setupZip.includes(Buffer.from('.env')), 'setup zip should include .env');
    assert(!setupZip.includes(Buffer.from('nested.dll')), 'setup zip must not include folder DLLs');
    assert(setupZip.includes(Buffer.from('STORE_ID=store-001')), 'setup store id');
    await setupResult.cleanup();

    console.log('billing-client-package.selftest: ok');
  } finally {
    rmSync(artifactDir, { recursive: true, force: true });
    rmSync(singleDir, { recursive: true, force: true });
    if (previousArtifact === undefined) delete process.env.BILLING_CLIENT_ARTIFACT_DIR;
    else process.env.BILLING_CLIENT_ARTIFACT_DIR = previousArtifact;
    if (previousSingle === undefined) delete process.env.BILLING_CLIENT_SINGLE_EXE_PATH;
    else process.env.BILLING_CLIENT_SINGLE_EXE_PATH = previousSingle;
    if (previousSetup === undefined) delete process.env.BILLING_CLIENT_SETUP_EXE_PATH;
    else process.env.BILLING_CLIENT_SETUP_EXE_PATH = previousSetup;
    if (previousApi === undefined) delete process.env.PUBLIC_CENTRAL_API_BASE;
    else process.env.PUBLIC_CENTRAL_API_BASE = previousApi;
    if (previousOrigin === undefined) delete process.env.API_PUBLIC_ORIGIN;
    else process.env.API_PUBLIC_ORIGIN = previousOrigin;
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
