import { Entity, Column, PrimaryGeneratedColumn, Index } from "typeorm";
import { PUSH_IDENTITY_MAX_LENGTH } from "../push-identity";
import { ENDPOINT_MAX_LENGTH } from "../endpoint-guard";

/**
 * Encryption key of a device. Lives in its own table and not in TokenConfiguration: with `synchronize: true`
 * an older build starting against the same database would drop columns it does not know, and the keys with them.
 */
@Entity()
@Index(["token", "os"], { unique: true })
export class TokenKey {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ length: PUSH_IDENTITY_MAX_LENGTH })
  token: string;

  @Column({ length: PUSH_IDENTITY_MAX_LENGTH })
  os: string;

  @Column()
  v: number;

  @Column({ length: 87, comment: "P-256 public key, uncompressed, base64url" })
  p256dh: string;

  @Column({ length: 22, comment: "RFC 8291 auth secret, base64url" })
  auth: string;

  @Column({ type: "varchar", length: ENDPOINT_MAX_LENGTH, nullable: true, comment: "UnifiedPush endpoint the token is the SHA-256 of" })
  endpoint: string | null;

  @Column({ type: "timestamp", default: () => "CURRENT_TIMESTAMP" })
  created: Date;
}
