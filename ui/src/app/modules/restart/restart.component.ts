/* global NodeJS */
import { NgClass } from '@angular/common'
import { Component, inject, OnDestroy, OnInit } from '@angular/core'
import { ActivatedRoute, Router } from '@angular/router'
import { TranslatePipe, TranslateService } from '@ngx-translate/core'
import { ToastrService } from 'ngx-toastr'

import { ApiService } from '@/app/core/api.service'
import { SettingsService } from '@/app/core/settings.service'
import { IoNamespace, WsService } from '@/app/core/ws.service'

@Component({
  templateUrl: './restart.component.html',
  styleUrls: ['./restart.component.scss'],
  standalone: true,
  imports: [
    NgClass,
    TranslatePipe,
  ],
})
export class RestartComponent implements OnInit, OnDestroy {
  private $api = inject(ApiService)
  private $route = inject(ActivatedRoute)
  private $router = inject(Router)
  private $settings = inject(SettingsService)
  private $toastr = inject(ToastrService)
  private $translate = inject(TranslateService)
  private $ws = inject(WsService)
  private checkTimeout: NodeJS.Timeout
  private checkDelay: NodeJS.Timeout
  private io: IoNamespace
  private refreshOnceBackOnline = false

  public uiOnline = false
  public error: any = false
  public resp: any = {}
  public timeout = false

  public ngOnInit() {
    this.io = this.$ws.connectToNamespace('status')
    this.io.connected.subscribe(() => {
      this.io.socket.emit('monitor-server-status')
      this.$settings.getAppSettings().catch(() => { /* do nothing */ })
    })

    // Some custom flow can be run via the use of query params
    const queryParams = this.$router.parseUrl(this.$router.url).queryParams

    // (1) Actions like accessory cache removal have already started the restart process, so we don't need to do it again
    const restarting = queryParams.restarting === 'true'

    // (2) Actions like updating the UI require a full page reload once the server is back online
    this.refreshOnceBackOnline = queryParams.refreshOnceBackOnline === 'true'

    if (restarting) {
      this.uiOnline = true
      this.checkIfServerUp()
    } else {
      this.$api.put('/server/restart', {}).subscribe({
        next: (data) => {
          this.resp = data
          this.checkIfServerUp()
          if (!data.restartingUI) {
            this.uiOnline = true
          }
        },
        error: (error) => {
          console.error(error)
          this.error = this.$translate.instant('restart.toast_server_restart_error')
          this.$toastr.error(this.$translate.instant('restart.toast_server_restart_error'), this.$translate.instant('toast.title_error'))
        },
      })
    }
  }

  public viewLogs() {
    // Check if webroot has changed during restart
    if (this.$settings.webroot !== this.$settings.originalWebroot) {
      this.$router.navigate(!this.$settings.webroot || this.$settings.webroot === '/' ? ['/logs'] : [`${this.$settings.webroot}/logs`], { replaceUrl: true })
    } else {
      this.$router.navigate(['/logs'], { relativeTo: this.$route })
    }
  }

  public ngOnDestroy() {
    this.io.end()

    clearTimeout(this.checkDelay)
    clearTimeout(this.checkTimeout)
  }

  private checkIfServerUp() {
    this.checkDelay = setTimeout(() => {
      // Listen to homebridge-status events to see when it's back online
      this.io.socket.on('homebridge-status', (data) => {
        this.uiOnline = true
        if (data.status === 'up' || data.status === 'pending') {
          if (this.refreshOnceBackOnline) {
            // Take the user back to the status page and do a full reload
            window.location.href = './'
          } else {
            this.$toastr.success(this.$translate.instant('restart.toast_server_restarted'), this.$translate.instant('toast.title_success'))

            // Check if webroot has changed during restart
            if (this.$settings.webroot !== this.$settings.originalWebroot) {
              this.$router.navigate(!this.$settings.webroot || this.$settings.webroot === '/' ? ['/'] : [`${this.$settings.webroot}/`], { replaceUrl: true })
            } else {
              this.$router.navigate(['/'], { relativeTo: this.$route })
            }
          }
        }
      })
    }, 7000)

    this.checkTimeout = setTimeout(() => {
      this.$toastr.warning(
        this.$translate.instant('restart.toast_server_restart_timeout'),
        this.$translate.instant('toast.title_warning'),
        {
          timeOut: 10000,
        },
      )
      this.timeout = true
    }, 40000)
  }
}
