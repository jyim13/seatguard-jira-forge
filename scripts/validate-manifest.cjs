const { FullValidationProcessor } = require('@forge/manifest');

async function main() {
  const processor = new FullValidationProcessor({ deprecatedRuntimes: [] });
  const result = await processor.process('./manifest.yml');

  if (!result.success) {
    console.error('manifest.yml validation failed:');
    console.error(JSON.stringify(result.errors, null, 2));
    process.exit(1);
  }

  console.log('manifest.yml validation passed (0 errors).');
}

main().catch((err) => {
  console.error('Unexpected error during manifest validation:', err);
  process.exit(1);
});
