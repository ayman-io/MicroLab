import type { Cpu8086Engine } from '@/features/cpu8086/domain/cpu-engine';
import { toPhysicalAddress } from '@/features/cpu8086/domain/memory';
import type { ProgramImage } from '@/features/assembler/domain/types';

/**
 * Loads a flat or small-memory-model ProgramImage into the emulated 1 MB guest RAM,
 * sets up CS:IP, DS, ES, SS:SP, and applies segment relocations.
 */
export function loadProgramImage(
  engine: Cpu8086Engine,
  image: ProgramImage
): void {
  engine.reset(true);

  if (image.dataBytes.length > 0) {
    engine.memory.loadBytes(image.dataSegment, 0, image.dataBytes);
  }
  if (image.codeBytes.length > 0) {
    engine.memory.loadBytes(image.codeSegment, image.entryOffset && image.model === 'flat' ? image.entryOffset : 0, image.codeBytes);
  }

  // Apply explicit segment relocations (e.g. `@data` -> actual dataSegment)
  for (const reloc of image.relocations) {
    const segVal =
      reloc.target === 'data'
        ? image.dataSegment
        : reloc.target === 'code'
          ? image.codeSegment
          : image.stackSegment;
    const baseSeg = reloc.inSegment === 'data' ? image.dataSegment : image.codeSegment;
    const phys = toPhysicalAddress(baseSeg, reloc.offset);
    engine.memory.writeWord(phys, segVal & 0xffff);
  }

  engine.setReg16('CS', image.codeSegment & 0xffff);
  engine.setReg16('IP', image.entryOffset & 0xffff);
  engine.setReg16('DS', image.dataSegment & 0xffff);
  engine.setReg16('ES', image.dataSegment & 0xffff);
  engine.setReg16('SS', image.stackSegment & 0xffff);
  engine.setReg16('SP', image.initialSp & 0xffff);
}
