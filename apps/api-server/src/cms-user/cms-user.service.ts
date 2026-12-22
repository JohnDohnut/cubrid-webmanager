import { CmsHttpsClientService } from '@cms-https-client/cms-https-client.service';
import { BaseService, HandleCmsErrors } from '@common';
import { HostService } from '@host';
import { Injectable } from '@nestjs/common';
import { assertCmsAdminHost, isCmsAdminHost } from './cms-admin';
import { ownAuthorityOf, UNKNOWN_AUTHORITY } from './cms-own-authority';
import { addCmsUserBoth, updateCmsUserBoth } from './cms-user-save';
import {
  AddDbmtUserClientResponse,
  AddDbmtUserRequest,
  CmsOwnAuthorityResponse,
  DeleteDbmtUserClientResponse,
  GetDbmtUserInfoClientResponse,
  SetDbmtPasswdClientResponse,
  UpdateDbmtUserClientResponse,
  UpdateDbmtUserRequest,
} from '@api-interfaces';
import {
  DeleteDbmtUserCmsRequest,
  GetDbmtUserInfoNewCmsRequest,
  GetDbmtUserInfoCmsRequest,
  SetDbmtPasswdCmsRequest,
} from '@type/cms-request';
import {
  DeleteDbmtUserCmsResponse,
  GetDbmtUserInfoCmsResponse,
  SetDbmtPasswdCmsResponse,
} from '@type/cms-response';

/**
 * Service for CMS (DBMT) user operations: get list, update, delete, set password.
 *
 * @category Business Services
 * @since 1.0.0
 */
@Injectable()
export class CmsUserService extends BaseService {
  constructor(
    protected readonly hostService: HostService,
    protected readonly cmsClient: CmsHttpsClientService
  ) {
    super(hostService, cmsClient);
  }

  /**
   * Add a DBMT (CMS) user on the host.
   * CMS tasks: adddbmtuser_new (authority bits), then updatedbmtuser (old fields).
   * Response: the second task's dblist and userlist.
   *
   * @param userId User ID from JWT
   * @param hostUid Host UID
   * @param request targetid, password, casauth, dbcreate, statusmonitorauth
   * @returns AddDbmtUserClientResponse dblist and userlist
   */
  @HandleCmsErrors()
  async addDbmtUser(
    userId: string,
    hostUid: string,
    request: AddDbmtUserRequest
  ): Promise<AddDbmtUserClientResponse> {
    assertCmsAdminHost(await this.hostService.findHostInternal(userId, hostUid));
    const response = await addCmsUserBoth(this.sendCms(userId, hostUid), request);

    return {
      dblist: response.dblist ?? [],
      userlist: response.userlist ?? [],
    };
  }

  /**
   * Get DBMT user info (dblist, userlist). CMS task: getdbmtuserinfo.
   */
  @HandleCmsErrors()
  async getDbmtUserInfo(
    userId: string,
    hostUid: string
  ): Promise<GetDbmtUserInfoClientResponse> {
    const cmsRequest: GetDbmtUserInfoCmsRequest = { task: 'getdbmtuserinfo' };
    const response = await this.executeCmsRequest<
      GetDbmtUserInfoCmsRequest,
      GetDbmtUserInfoCmsResponse
    >(userId, hostUid, cmsRequest);

    return {
      dblist: response.dblist ?? [],
      userlist: response.userlist ?? [],
    };
  }

  /**
   * The authority of the CMS account this host is connected with, for the
   * screen to turn off what CMS would refuse. Unknown (nothing turned off)
   * when CMS does not answer it: an account without DBC or DBO may not read
   * the list, and an old CMS may not have the task.
   */
  async getOwnAuthority(userId: string, hostUid: string): Promise<CmsOwnAuthorityResponse> {
    const host = await this.hostService.findHostInternal(userId, hostUid);
    if (isCmsAdminHost(host)) return { admin: true, bits: null };
    try {
      const response = await this.executeCmsRequest<GetDbmtUserInfoNewCmsRequest, { userlist?: unknown }>(
        userId,
        hostUid,
        { task: 'getdbmtuserinfo_new' },
        { timeoutMs: 10_000 }
      );
      return ownAuthorityOf(response, host.id);
    } catch {
      return UNKNOWN_AUTHORITY;
    }
  }

  /**
   * Update DBMT user. CMS tasks: updatedbmtuser_new (authority bits), then updatedbmtuser (old fields).
   */
  @HandleCmsErrors()
  async updateDbmtUser(
    userId: string,
    hostUid: string,
    request: UpdateDbmtUserRequest
  ): Promise<UpdateDbmtUserClientResponse> {
    assertCmsAdminHost(await this.hostService.findHostInternal(userId, hostUid));
    const response = await updateCmsUserBoth(this.sendCms(userId, hostUid), request);

    return {
      dblist: response.dblist ?? [],
      userlist: response.userlist ?? [],
    };
  }

  /**
   * Delete DBMT user. CMS task: deletedbmtuser.
   */
  @HandleCmsErrors()
  async deleteDbmtUser(
    userId: string,
    hostUid: string,
    targetid: string
  ): Promise<DeleteDbmtUserClientResponse> {
    assertCmsAdminHost(await this.hostService.findHostInternal(userId, hostUid));
    const cmsRequest: DeleteDbmtUserCmsRequest = {
      task: 'deletedbmtuser',
      targetid,
    };

    const response = await this.executeCmsRequest<
      DeleteDbmtUserCmsRequest,
      DeleteDbmtUserCmsResponse
    >(userId, hostUid, cmsRequest);

    return {
      dblist: response.dblist ?? [],
      userlist: response.userlist ?? [],
    };
  }

  /**
   * Set DBMT user password. CMS task: setdbmtpasswd.
   */
  @HandleCmsErrors()
  async setDbmtPasswd(
    userId: string,
    hostUid: string,
    targetid: string,
    newpassword: string
  ): Promise<SetDbmtPasswdClientResponse> {
    // Every account may change its own password (the host's Change Password);
    // another user's password takes the admin account.
    assertCmsAdminHost(await this.hostService.findHostInternal(userId, hostUid), { targetid });
    const cmsRequest: SetDbmtPasswdCmsRequest = {
      task: 'setdbmtpasswd',
      targetid,
      newpassword,
    };

    const response = await this.executeCmsRequest<
      SetDbmtPasswdCmsRequest,
      SetDbmtPasswdCmsResponse
    >(userId, hostUid, cmsRequest);

    return { success: true };
  }
}
