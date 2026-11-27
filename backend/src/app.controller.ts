import { Controller, Get } from "@nestjs/common";
import { AppService } from "./app.service";
import { Public } from "./auth/decorators";

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) { }

  @Public()
  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  // Public so the Docker health check works without a session.
  @Public()
  @Get("health/database")
  getDatabaseHealth(): Promise<{ status: "ok" }> {
    return this.appService.getDatabaseHealth();
  }
}
