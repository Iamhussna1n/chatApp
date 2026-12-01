data "aws_availability_zones" "available" {
  state = "available"
}

locals {
  azs = slice(data.aws_availability_zones.available.names, 0, 2)

  public_subnets = {
    "${local.azs[0]}" = { cidr = "10.20.0.0/24", index = 0 }
    "${local.azs[1]}" = { cidr = "10.20.1.0/24", index = 1 }
  }
  app_subnets = {
    "${local.azs[0]}" = { cidr = "10.20.10.0/24", index = 0 }
    "${local.azs[1]}" = { cidr = "10.20.11.0/24", index = 1 }
  }
  db_subnets = {
    "${local.azs[0]}" = { cidr = "10.20.20.0/24", index = 0 }
    "${local.azs[1]}" = { cidr = "10.20.21.0/24", index = 1 }
  }
}

resource "aws_vpc" "main" {
  cidr_block           = "10.20.0.0/16"
  enable_dns_support   = true
  enable_dns_hostnames = true

  tags = merge(var.default_tags, { Name = "${var.project_name}-vpc" })
}

resource "aws_internet_gateway" "main" {
  vpc_id = aws_vpc.main.id

  tags = merge(var.default_tags, { Name = "${var.project_name}-igw" })
}

resource "aws_subnet" "public" {
  for_each = local.public_subnets

  vpc_id                  = aws_vpc.main.id
  cidr_block              = each.value.cidr
  availability_zone       = each.key
  map_public_ip_on_launch = true

  tags = merge(var.default_tags, { Name = "${var.project_name}-public-${each.value.index}" })
}

resource "aws_subnet" "app" {
  for_each = local.app_subnets

  vpc_id            = aws_vpc.main.id
  cidr_block        = each.value.cidr
  availability_zone = each.key

  tags = merge(var.default_tags, { Name = "${var.project_name}-app-${each.value.index}" })
}

resource "aws_subnet" "db" {
  for_each = local.db_subnets

  vpc_id            = aws_vpc.main.id
  cidr_block        = each.value.cidr
  availability_zone = each.key

  tags = merge(var.default_tags, { Name = "${var.project_name}-db-${each.value.index}" })
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.main.id

  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.main.id
  }

  tags = merge(var.default_tags, { Name = "${var.project_name}-public" })
}

resource "aws_route_table_association" "public" {
  for_each = aws_subnet.public

  subnet_id      = each.value.id
  route_table_id = aws_route_table.public.id
}

# shortcut: one shared NAT gateway instead of one per AZ (accepted cost
# deviation). Upgrade: add a second aws_nat_gateway plus aws_eip in the
# second public subnet and point each private route table at the NAT in
# its own AZ, so one AZ outage does not blackhole the other.
resource "aws_eip" "nat" {
  domain = "vpc"

  tags = merge(var.default_tags, { Name = "${var.project_name}-nat" })
}

resource "aws_nat_gateway" "main" {
  allocation_id = aws_eip.nat.id
  subnet_id     = aws_subnet.public[local.azs[0]].id

  tags = merge(var.default_tags, { Name = "${var.project_name}-nat" })

  depends_on = [aws_internet_gateway.main]
}

resource "aws_route_table" "app" {
  vpc_id = aws_vpc.main.id

  route {
    cidr_block     = "0.0.0.0/0"
    nat_gateway_id = aws_nat_gateway.main.id
  }

  tags = merge(var.default_tags, { Name = "${var.project_name}-app" })
}

resource "aws_route_table_association" "app" {
  for_each = aws_subnet.app

  subnet_id      = each.value.id
  route_table_id = aws_route_table.app.id
}

resource "aws_route_table" "db" {
  vpc_id = aws_vpc.main.id

  route {
    cidr_block     = "0.0.0.0/0"
    nat_gateway_id = aws_nat_gateway.main.id
  }

  tags = merge(var.default_tags, { Name = "${var.project_name}-db" })
}

resource "aws_route_table_association" "db" {
  for_each = aws_subnet.db

  subnet_id      = each.value.id
  route_table_id = aws_route_table.db.id
}
