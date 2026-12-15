import { Body, Controller, Param, Post, Request } from '@nestjs/common';
import { HaApplyInfoAllDto, HaApplyInfoOneDto } from './ha-applyinfo.dto';
import { HaApplyInfoService } from './ha-applyinfo.service';
import { SkipActionLog } from '@api-log/log-action.decorator';

/** POC (HA applyinfo): HA copy and apply state of this host's HA databases. */
@Controller(':hostUid/ha/applyinfo')
export class HaApplyInfoController {
  constructor(private readonly service: HaApplyInfoService) {}

  /** @route POST /:hostUid/ha/applyinfo/all */
  @SkipActionLog()
  @Post('all')
  async all(@Request() req, @Param('hostUid') hostUid: string, @Body() body: HaApplyInfoAllDto) {
    return this.service.applyInfoAll(req.user.sub, hostUid, body);
  }

  /** @route POST /:hostUid/ha/applyinfo/one */
  @SkipActionLog()
  @Post('one')
  async one(@Request() req, @Param('hostUid') hostUid: string, @Body() body: HaApplyInfoOneDto) {
    return this.service.applyInfoOne(req.user.sub, hostUid, body);
  }
}
