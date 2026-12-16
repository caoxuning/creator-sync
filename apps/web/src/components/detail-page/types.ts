import type {components} from '../../lib/generated-api';

export type PageWorkspace=components['schemas']['PageWorkspace'];
export type PageContent=components['schemas']['PageContent'];
export type PageBlock=PageContent['blocks'][number];
export type HeadingBlock=components['schemas']['HeadingBlock'];
export type TextBlock=components['schemas']['TextBlock'];
export type ImageBlock=components['schemas']['ImageBlock'];
export type ParametersBlock=components['schemas']['ParametersBlock'];
export type ParameterRow=components['schemas']['ParameterRow'];
export type PageVersionOut=components['schemas']['PageVersionOut'];
export type PageManifestItem=components['schemas']['PageManifestItem'];
export type PageImageOut=components['schemas']['PageImageOut'];
export type PageImagePage=components['schemas']['PageImagePage'];
