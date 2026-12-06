import { execFile } from 'child_process'
import { promisify } from 'util'
import { readFile, rm, writeFile } from 'fs/promises'

const execFileAsync = promisify(execFile)

// git 不读 Windows 系统代理，开系统代理时同步全局 http.proxy，关闭时还原用户原值
interface Snapshot {
  original: string | null
  managed: string | null
}

function isLoopbackProxy(value: string): boolean {
  try {
    const host = new URL(value.includes('://') ? value : `http://${value}`).hostname
    return host === '127.0.0.1' || host === 'localhost' || host === '[::1]'
  } catch {
    return false
  }
}

export class GitProxy {
  private queue: Promise<void> = Promise.resolve()

  constructor(
    private snapshotPath: string,
    private logger: (msg: string) => void,
    private env: NodeJS.ProcessEnv = process.env
  ) {}

  // 只接管未设置或指向本机的代理，用户自己配的外部代理不动
  sync(host: string, port: number): Promise<void> {
    return this.enqueue(async () => {
      await this.restoreNow()
      const current = await this.read()
      const desired = `http://${host}:${port}`
      if (current === desired || (current && !isLoopbackProxy(current))) return
      await writeFile(this.snapshotPath, JSON.stringify({ original: current, managed: desired }))
      await this.write(desired)
      this.logger(`[GitProxy] http.proxy -> ${desired}`)
    })
  }

  restore(): Promise<void> {
    return this.enqueue(() => this.restoreNow())
  }

  private enqueue(task: () => Promise<void>): Promise<void> {
    const run = this.queue.then(task).catch((err) => this.logger(`[GitProxy] ${err}`))
    this.queue = run
    return run
  }

  private async restoreNow(): Promise<void> {
    let snapshot: Snapshot
    try {
      snapshot = JSON.parse(await readFile(this.snapshotPath, 'utf8'))
    } catch {
      return
    }
    // 用户期间手动改过 http.proxy 就保留用户的值
    if ((await this.read()) === snapshot.managed) {
      await this.write(snapshot.original)
      this.logger(`[GitProxy] http.proxy restored -> ${snapshot.original ?? '(unset)'}`)
    }
    await rm(this.snapshotPath, { force: true })
  }

  private async read(): Promise<string | null> {
    try {
      const { stdout } = await this.git('--get', 'http.proxy')
      return stdout.trim() || null
    } catch (err) {
      if ((err as { code?: unknown }).code === 1) return null // 未设置
      throw err
    }
  }

  private async write(value: string | null): Promise<void> {
    if (value) {
      await this.git('--replace-all', 'http.proxy', value)
    } else if (await this.read()) {
      await this.git('--unset-all', 'http.proxy')
    }
  }

  private git(...args: string[]) {
    return execFileAsync('git', ['config', '--global', ...args], { env: this.env, windowsHide: true })
  }
}
