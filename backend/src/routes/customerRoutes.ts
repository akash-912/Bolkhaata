import { Router } from "express";
import {
  createCustomer,
  deleteCustomer,
  getCustomer,
  listCustomers,
  updateCustomer,
} from "../controllers/customerController";

export const customerRoutes = Router();

customerRoutes.get("/", listCustomers);
customerRoutes.post("/", createCustomer);
customerRoutes.get("/:id", getCustomer);
customerRoutes.patch("/:id", updateCustomer);
customerRoutes.delete("/:id", deleteCustomer);
