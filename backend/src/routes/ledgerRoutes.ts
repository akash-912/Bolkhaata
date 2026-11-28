import { Router } from "express";
import {
  getRecentLedgerActivity,
  getShopTotals,
  postCredit,
  postRepayment,
} from "../controllers/ledgerController";

export const ledgerRoutes = Router();

ledgerRoutes.get("/recent", getRecentLedgerActivity);
ledgerRoutes.get("/totals", getShopTotals);
ledgerRoutes.post("/credit", postCredit);
ledgerRoutes.post("/repayment", postRepayment);
