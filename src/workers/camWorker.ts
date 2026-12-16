import {runManufacturingAudit} from '../engine/audit';
import {runKsuNesting} from '../engine/nesting';
import {CamWorkerRequest, CamWorkerResponse} from '../types/cabinet';

self.onmessage = (event: MessageEvent<CamWorkerRequest>) => {
  const {requestId, room, modules, panels, ops, nestingConfig} = event.data;

  const auditIssues = runManufacturingAudit(
    room,
    modules,
    panels,
    ops,
    nestingConfig,
  );
  const nestingResult = runKsuNesting(panels, ops, nestingConfig);

  const response: CamWorkerResponse = {
    requestId,
    auditIssues,
    nestingResult,
  };

  self.postMessage(response);
};
