import { parseMermaid, serializeMermaid } from './src/index.ts';
import { converterRegistry } from './src/converter/registry.ts';
import { ClassAssembler } from './src/assembler/class-assembler.ts';

const code = `classDiagram
    Animal <|-- Duck
    Animal <|-- Fish
    Animal <|-- Zebra
    Animal : +int age
    Animal : +String gender
    Animal: +isMammal()
    Animal: +mate()`;

const parse1 = parseMermaid(code);
console.log('=== Parse 1 success:', parse1.success);
console.log('=== Canvas diagramType:', parse1.canvas?.diagramType);
console.log('=== Canvas direction:', parse1.canvas?.direction);
console.log('=== Canvas metadata:', JSON.stringify(parse1.canvas?.metadata, null, 2));
console.log('=== Canvas nodes count:', parse1.canvas?.nodes?.length);
console.log('=== Canvas edges count:', parse1.canvas?.edges?.length);

// 检查 ConverterRegistry.serialize 输出的 blocks
const blocks = converterRegistry.serialize(parse1.canvas, 'classDiagram');
console.log('\n=== ConverterRegistry.serialize blocks count:', blocks.length);
console.log('=== Blocks:');
blocks.forEach((b, i) => {
  console.log(`  [${i}] type=${b.type} indent=${b.indent} rawText="${b.rawText}"`);
});

// 检查 ClassAssembler 输出
const assembler = new ClassAssembler();
const body = assembler.assemble(blocks);
console.log('\n=== ClassAssembler body START ===');
console.log(body);
console.log('=== ClassAssembler body END ===');

// 完整 serializeMermaid 输出
const serializeResult = serializeMermaid(parse1.canvas);
console.log('\n=== serializeMermaid output START ===');
console.log(serializeResult.mermaid);
console.log('=== serializeMermaid output END ===');
console.log('=== Output length:', serializeResult.mermaid.length);
console.log('=== Output line-by-line:');
serializeResult.mermaid.split('\n').forEach((line, i) => {
  console.log(`  Line ${i + 1}: "${line}"`);
});

const parse2 = parseMermaid(serializeResult.mermaid);
console.log('\n=== Parse 2 success:', parse2.success);
if (!parse2.success) {
  console.log('=== Parse 2 errors:', JSON.stringify(parse2.errors, null, 2));
}
